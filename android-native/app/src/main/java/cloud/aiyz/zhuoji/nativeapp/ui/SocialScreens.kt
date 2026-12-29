package cloud.aiyz.zhuoji.nativeapp.ui

import android.content.Context
import android.content.Intent
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import cloud.aiyz.zhuoji.nativeapp.R
import cloud.aiyz.zhuoji.nativeapp.data.*
import coil.compose.AsyncImage
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject

@Composable
fun SocialAvatar(user: SocialUser, size: Dp = 42.dp, skin: Skin = LocalSkin.current) {
    val url = Api.avatarUrl(user.avatar)
    Box(
        Modifier.size(size).clip(CircleShape).background(skin.deep).border(1.dp, skin.line, CircleShape),
        contentAlignment = Alignment.Center
    ) {
        Text(user.initial, color = skin.accent, fontSize = (size.value * 0.4f).sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
        if (url != null) {
            AsyncImage(model = url, contentDescription = user.displayName, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        }
    }
}

@Composable
private fun PersonStatCell(
    value: String,
    label: String,
    skin: Skin,
    modifier: Modifier = Modifier,
    accent: Boolean = false,
    onClick: (() -> Unit)? = null
) {
    val content: @Composable () -> Unit = {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(value, color = if (accent) skin.accent else skin.ink, fontSize = 19.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif, maxLines = 1)
            Text(label, color = skin.muted, fontSize = 12.sp)
        }
    }
    if (onClick != null) {
        PressBox(onClick = onClick, modifier = modifier, pressedScale = 0.97f) { content() }
    } else {
        Box(modifier, contentAlignment = Alignment.Center) { content() }
    }
}

@Composable
fun FollowPill(following: Boolean, skin: Skin, onClick: () -> Unit) {
    PressBox(onClick = onClick, pressedScale = 0.96f) {
        Box(
            Modifier.height(30.dp)
                .background(if (following) skin.card else skin.accent, CircleShape)
                .border(1.dp, if (following) skin.line else Color.Transparent, CircleShape)
                .padding(horizontal = 13.dp),
            contentAlignment = Alignment.Center
        ) {
            Text(
                if (following) "已关注" else "关注",
                color = if (following) skin.ink else skin.onAccent,
                fontSize = 12.sp,
                fontWeight = if (following) FontWeight.Medium else FontWeight.SemiBold
            )
        }
    }
}

// ── 粉丝 / 关注列表 ────────────────────────────────────────

@Composable
fun UserListScreen(
    userId: String,
    followers: Boolean,
    onBack: () -> Unit,
    onOpenUser: (String) -> Unit
) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var users by remember { mutableStateOf<List<SocialUser>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    val title = if (followers) "粉丝" else "关注"

    suspend fun load() {
        try {
            val path = "/api/users/${enc(userId)}/" + if (followers) "followers" else "following"
            users = Api.get(path).arr("list").objs().map(::parseSocialUser)
            error = ""
        } catch (e: ApiException) { error = e.message ?: "加载失败" }
        catch (e: Exception) { error = "拿不到列表，检查一下网络" }
        loading = false
    }
    LaunchedEffect(userId, followers) { load() }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = title, backLabel = "返回", onBack = onBack)
            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                if (error.isNotBlank()) Text(error, color = skin.danger, fontSize = 13.sp)
                when {
                    loading && users.isEmpty() -> Box(Modifier.fillMaxWidth().padding(top = 60.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp, modifier = Modifier.size(26.dp))
                    }
                    users.isEmpty() -> Column(Modifier.fillMaxWidth().padding(top = 80.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        SfIcon("person.2", tint = skin.muted.copy(alpha = 0.6f), size = 34.dp, strokeWidth = 1.4f)
                        Text(if (followers) "还没有粉丝" else "还没有关注任何人", color = skin.muted, fontSize = 14.sp)
                    }
                    else -> {
                        Text("$title · ${users.size} 人", color = skin.muted, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 4.dp))
                        Column(Modifier.fillMaxWidth().lineCard(skin, 18.dp)) {
                            users.forEachIndexed { index, u ->
                                if (index > 0) HorizontalDivider(color = skin.line, thickness = 1.dp, modifier = Modifier.padding(start = 64.dp))
                                Row(
                                    Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    Row(
                                        Modifier.weight(1f).clickable { onOpenUser(u.id) },
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                                    ) {
                                        SocialAvatar(u, 42.dp, skin)
                                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                            Text(u.displayName, color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text("@${u.username} · ${u.levelName}", color = skin.muted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        }
                                    }
                                    if (u.id != AuthStore.user?.id) {
                                        FollowPill(following = u.isFollowing, skin = skin) {
                                            scope.launch {
                                                try {
                                                    val res = Api.postEmpty("/api/users/${enc(u.id)}/follow")
                                                    users = users.map { if (it.id == u.id) it.copy(isFollowing = res.b("following")) else it }
                                                } catch (_: Exception) { toast("操作失败，稍后再试") }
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
    }
}


@Composable
private fun RowLine(skin: Skin) {
    HorizontalDivider(color = skin.line, thickness = 1.dp, modifier = Modifier.padding(start = 52.dp))
}

@Composable
private fun SocialMenuRow(title: String, icon: String, skin: Skin, tint: Color, onClick: () -> Unit) {
    PressBox(onClick = onClick, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
        Row(
            Modifier.fillMaxWidth().height(52.dp).padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Box(Modifier.width(28.dp), contentAlignment = Alignment.Center) {
                SfIcon(icon, tint = skin.accent, size = 17.dp, strokeWidth = 1.9f)
            }
            Text(title, color = tint, fontSize = 15.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
            SfIcon("chevron.right", tint = skin.muted.copy(alpha = 0.5f), size = 12.dp, strokeWidth = 2f)
        }
    }
}

// ── 他人主页 ───────────────────────────────────────────────

@Composable
fun UserProfileScreen(
    userId: String,
    onBack: () -> Unit,
    onOpenRecipe: (Recipe) -> Unit,
    onOpenFollowers: (String) -> Unit,
    onOpenFollowing: (String) -> Unit
) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    val ctx = LocalContext.current
    var user by remember { mutableStateOf<SocialUser?>(null) }
    var recipes by remember { mutableStateOf<List<Recipe>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var menuOpen by remember { mutableStateOf(false) }
    var showReport by remember { mutableStateOf(false) }
    var reportReason by remember { mutableStateOf("") }
    var reportDetail by remember { mutableStateOf("") }
    var reportBusy by remember { mutableStateOf(false) }

    suspend fun load() {
        try {
            val res = Api.get("/api/users/${enc(userId)}")
            val profile = parseSocialProfile(res)
            user = profile.user
            recipes = profile.recipes
            error = ""
        } catch (e: ApiException) { error = e.message ?: "加载失败" }
        catch (e: Exception) { error = "拿不到主页信息，检查一下网络" }
        loading = false
    }
    LaunchedEffect(userId) { load() }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "个人主页", backLabel = "返回", onBack = onBack, actions = {
                val u = user
                if (u != null && !u.isMe && u.id != AuthStore.user?.id) {
                    Box {
                        PressBox(onClick = { menuOpen = true }, modifier = Modifier.size(34.dp), pressedScale = 0.94f) {
                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                SfIcon("ellipsis.circle", tint = skin.ink, size = 21.dp, strokeWidth = 1.8f)
                            }
                        }
                        DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }, containerColor = skin.card) {
                            DropdownMenuItem(text = { Text("举报该用户", color = skin.ink, fontSize = 14.sp) }, onClick = {
                                menuOpen = false; reportReason = ""; reportDetail = ""; showReport = true
                            })
                            DropdownMenuItem(text = { Text("拉黑作者", color = skin.danger, fontSize = 14.sp) }, onClick = {
                                menuOpen = false
                                scope.launch {
                                    try {
                                        Api.post("/api/blocks", JSONObject().put("userId", userId))
                                        toast("已拉黑 ${u.displayName}")
                                    } catch (_: Exception) { toast("拉黑失败，稍后再试") }
                                }
                            })
                            DropdownMenuItem(text = { Text("分享主页", color = skin.ink, fontSize = 14.sp) }, onClick = {
                                menuOpen = false
                                val intent = Intent(Intent.ACTION_SEND).apply {
                                    type = "text/plain"
                                    putExtra(Intent.EXTRA_TEXT, "https://app.aiyz.cloud")
                                }
                                try { ctx.startActivity(Intent.createChooser(intent, "分享主页")) } catch (_: Exception) {}
                            })
                        }
                    }
                }
            })
            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                if (error.isNotBlank()) Text(error, color = skin.danger, fontSize = 13.sp)
                val u = user
                if (u == null && loading) {
                    Box(Modifier.fillMaxWidth().padding(top = 70.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp, modifier = Modifier.size(26.dp))
                    }
                } else if (u != null) {
                    Row(
                        Modifier.fillMaxWidth().softCard(skin, 22.dp, shadow = true).padding(18.dp),
                        verticalAlignment = Alignment.Top,
                        horizontalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        SocialAvatar(u, 60.dp, skin)
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(u.displayName, color = skin.ink, fontSize = 21.sp, fontWeight = FontWeight.Bold)
                            Text("@${u.username} · ${u.levelName}", color = skin.muted, fontSize = 13.sp)
                            if (u.title.isNotBlank()) {
                                Box(Modifier.padding(top = 2.dp).height(22.dp).background(skin.deep, CircleShape).padding(horizontal = 8.dp), contentAlignment = Alignment.Center) {
                                    Text(u.title, color = skin.accent, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                }
                            }
                        }
                        if (!u.isMe && u.id != AuthStore.user?.id) {
                            FollowPill(following = u.isFollowing, skin = skin) {
                                if (busy) return@FollowPill
                                busy = true
                                scope.launch {
                                    try {
                                        val res = Api.postEmpty("/api/users/${enc(userId)}/follow")
                                        val now = res.b("following")
                                        user = u.copy(isFollowing = now, followers = if (res.has("followers")) res.i("followers") else u.followers)
                                    } catch (_: Exception) { toast("操作失败，稍后再试") }
                                    busy = false
                                }
                            }
                        }
                    }

                    Row(Modifier.fillMaxWidth().height(76.dp).softCard(skin, 18.dp), verticalAlignment = Alignment.CenterVertically) {
                        PersonStatCell("${u.recipes}", "菜谱", skin, Modifier.weight(1f))
                        Box(Modifier.width(1.dp).height(34.dp).background(skin.line))
                        PersonStatCell("${u.likes}", "获赞", skin, Modifier.weight(1f))
                        Box(Modifier.width(1.dp).height(34.dp).background(skin.line))
                        PersonStatCell("${u.followers}", "粉丝", skin, Modifier.weight(1f), onClick = { onOpenFollowers(userId) })
                        Box(Modifier.width(1.dp).height(34.dp).background(skin.line))
                        PersonStatCell("${u.following}", "关注", skin, Modifier.weight(1f), onClick = { onOpenFollowing(userId) })
                    }

                    if (recipes.isNotEmpty()) {
                        Text("TA 的菜谱", color = skin.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(horizontal = 2.dp))
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            recipes.forEach { r ->
                                PressBox(onClick = { onOpenRecipe(r) }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.985f) {
                                    RecipeCardView(recipe = r, authorId = AuthStore.user?.id ?: "", skin = skin)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showReport) {
        val target = user
        AlertDialog(
            onDismissRequest = { if (!reportBusy) showReport = false },
            containerColor = skin.card,
            title = { Text("举报该用户", color = skin.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("举报 ${target?.displayName ?: "用户"}，提交后管理员会在后台处理并回复你。", color = skin.muted, fontSize = 12.5.sp)
                    OutlinedTextField(
                        value = reportReason, onValueChange = { reportReason = it.take(100) },
                        label = { Text("举报原因（必填）") }, singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = reportDetail, onValueChange = { reportDetail = it.take(300) },
                        label = { Text("补充说明（可选）") }, minLines = 2, maxLines = 4,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    if (reportBusy) return@TextButton
                    val r = reportReason.trim()
                    if (r.isEmpty()) { toast("请填写举报原因"); return@TextButton }
                    reportBusy = true
                    scope.launch {
                        try {
                            Api.reportUser(userId, r, reportDetail.trim())
                            showReport = false
                            toast("举报已提交，管理员会尽快核实处理")
                        } catch (e: ApiException) { toast(e.message ?: "提交失败") }
                        catch (_: Exception) { toast("提交失败，稍后再试") }
                        reportBusy = false
                    }
                }, enabled = !reportBusy && reportReason.trim().isNotEmpty()) {
                    Text(if (reportBusy) "提交中…" else "提交举报", color = skin.accent, fontWeight = FontWeight.SemiBold)
                }
            },
            dismissButton = {
                TextButton(onClick = { if (!reportBusy) showReport = false }) {
                    Text("取消", color = skin.muted)
                }
            }
        )
    }
}

// ── 广场：轮播 / 热榜 ──────────────────────────────────────

@Composable
fun SquareCarousel(slides: List<CarouselSlide>, onOpenSlide: (CarouselSlide) -> Unit) {
    val skin = LocalSkin.current
    val items = remember(slides) { slides.filter { it.enabled } }
    if (items.isEmpty()) return
    val pager = rememberPagerState(pageCount = { items.size })
    LaunchedEffect(items.size) {
        if (items.size <= 1) return@LaunchedEffect
        while (true) {
            delay(4500)
            try { pager.animateScrollToPage((pager.currentPage + 1) % items.size) } catch (_: Exception) {}
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        HorizontalPager(
            state = pager,
            modifier = Modifier.fillMaxWidth().height(150.dp).clip(RoundedCornerShape(20.dp))
                .border(1.dp, skin.cardStroke, RoundedCornerShape(20.dp))
                .shadow(8.dp, RoundedCornerShape(20.dp), ambientColor = skin.cardShadow, spotColor = skin.cardShadow)
        ) { page ->
            val item = items[page]
            Box(Modifier.fillMaxSize().clickable { onOpenSlide(item) }) {
                CarouselCover(item.image, skin)
                Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.02f), Color.Black.copy(alpha = 0.72f)))))
                Column(Modifier.align(Alignment.BottomStart).padding(horizontal = 13.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    if (item.tag.isNotBlank()) {
                        Box(Modifier.height(20.dp).background(Color(0xFFFFFDF9).copy(alpha = 0.94f), CircleShape).padding(horizontal = 8.dp), contentAlignment = Alignment.Center) {
                            Text(item.tag, color = Color(0xFF2B211B), fontSize = 10.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                    if (item.title.isNotBlank()) Text(item.title, color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, fontFamily = FontFamily.Serif, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (item.subtitle.isNotBlank()) Text(item.subtitle, color = Color.White.copy(alpha = 0.86f), fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
            items.indices.forEach { i ->
                val on = i == pager.currentPage
                Box(
                    Modifier.padding(horizontal = 2.5.dp).height(5.dp).width(if (on) 16.dp else 5.dp)
                        .background(if (on) skin.accent else skin.muted.copy(alpha = 0.28f), CircleShape)
                )
            }
        }
    }
}

@Composable
fun CarouselCover(image: String, skin: Skin = LocalSkin.current) {
    val raw = image.trim()
    val photoId: String? = if (raw.isBlank()) null else raw
    val url = if (raw.startsWith("http://") || raw.startsWith("https://")) raw else Api.photoUrl(photoId, thumb = false)
    if (url != null) {
        AsyncImage(model = url, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
    } else {
        Box(Modifier.fillMaxSize().background(Brush.linearGradient(listOf(skin.accent.copy(alpha = 0.75f), skin.ink.copy(alpha = 0.9f)))))
    }
}

@Composable
fun ActivityDetailDialog(slide: CarouselSlide, onDismiss: () -> Unit) {
    val skin = LocalSkin.current
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        SkinBackground {
            Box(Modifier.fillMaxSize()) {
                Column(
                    Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp).padding(top = 44.dp, bottom = 24.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    Box(Modifier.fillMaxWidth().height(210.dp).clip(RoundedCornerShape(22.dp)).border(1.dp, skin.cardStroke, RoundedCornerShape(22.dp))) {
                        CarouselCover(slide.image, skin)
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (slide.tag.isNotBlank()) {
                            Box(Modifier.height(22.dp).background(skin.accentSoft, CircleShape).padding(horizontal = 9.dp), contentAlignment = Alignment.Center) {
                                Text(slide.tag, color = skin.accent, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                        Text(slide.title.ifEmpty { "活动介绍" }, color = skin.ink, fontSize = 26.sp, fontWeight = FontWeight.ExtraBold, fontFamily = FontFamily.Serif)
                        if (slide.subtitle.isNotBlank()) Text(slide.subtitle, color = skin.muted, fontSize = 14.sp)
                    }
                    Text(slide.content.ifEmpty { "暂无活动介绍" }, color = skin.ink.copy(alpha = 0.9f), fontSize = 15.sp, lineHeight = 26.sp, modifier = Modifier.fillMaxWidth().softCard(skin, 18.dp, shadow = true).padding(16.dp))
                }
                PressBox(onClick = onDismiss, modifier = Modifier.align(Alignment.TopStart).padding(16.dp).size(38.dp), pressedScale = 0.94f) {
                    Box(Modifier.fillMaxSize().background(skin.card, CircleShape).border(1.dp, skin.line, CircleShape), contentAlignment = Alignment.Center) {
                        SfIcon("xmark", tint = skin.ink, size = 15.dp, strokeWidth = 2.2f)
                    }
                }
            }
        }
    }
}

@Composable
fun SquareCategoryGrid(recipes: List<Recipe>, onSelect: (RecipeCategory.Tile) -> Unit) {
    val skin = LocalSkin.current
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("菜品分类", color = skin.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(horizontal = 2.dp))
        RecipeCategory.tiles.chunked(5).forEach { rowTiles ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                rowTiles.forEach { tile ->
                    val count = recipes.count { r -> tile.tags.any { r.tags.contains(it) } }
                    PressBox(onClick = { onSelect(tile) }, modifier = Modifier.weight(1f), pressedScale = 0.97f) {
                        Column(
                            Modifier.fillMaxWidth().background(skin.card, RoundedCornerShape(12.dp))
                                .border(1.dp, skin.cardStroke, RoundedCornerShape(12.dp))
                                .padding(vertical = 6.dp, horizontal = 2.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(3.dp)
                        ) {
                            Box(Modifier.size(24.dp).background(skin.accentSoft, CircleShape), contentAlignment = Alignment.Center) {
                                Text(tile.char, color = skin.accent, fontSize = 12.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
                            }
                            Text(tile.title, color = skin.ink, fontSize = if (tile.id == "酱料半成品") 9.5.sp else 11.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("$count 道", color = skin.muted, fontSize = 9.5.sp, maxLines = 1)
                        }
                    }
                }
                repeat(5 - rowTiles.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

@Composable
fun SquareRanking(recipes: List<Recipe>, onOpenRecipe: (Recipe) -> Unit, onOpenAuthor: (String) -> Unit) {
    val skin = LocalSkin.current
    var showAll by remember { mutableStateOf(false) }
    val sorted = remember(recipes) {
        recipes.sortedWith(compareByDescending<Recipe> { it.likes }.thenByDescending { it.createdAt ?: 0.0 })
    }
    val shown = if (showAll) sorted else sorted.take(3)
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 2.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("本周热榜", color = skin.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
            PressBox(onClick = { showAll = !showAll }, pressedScale = 0.96f) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(if (showAll) "收起" else "完整榜单", color = skin.muted, fontSize = 12.sp)
                    SfIcon("chevron.right", tint = skin.muted, size = 10.dp, strokeWidth = 2f)
                }
            }
        }
        Column(Modifier.fillMaxWidth().softCard(skin, 18.dp, shadow = true)) {
            shown.forEachIndexed { index, r ->
                if (index > 0) HorizontalDivider(color = skin.line, thickness = 1.dp)
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    PressBox(onClick = { onOpenRecipe(r) }, modifier = Modifier.weight(1f), pressedScale = 0.99f) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("${index + 1}", color = if (index == 0) skin.accent else skin.muted, fontSize = 17.sp, fontWeight = FontWeight.ExtraBold, fontFamily = FontFamily.Serif, modifier = Modifier.width(18.dp), textAlign = TextAlign.Center)
                            CoverView(r.coverId, r.title, size = 46.dp, radius = 12.dp, skin = skin)
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Text(r.title, color = skin.ink, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text("${r.steps.size} 步 · ${r.ingredients.size} 种食材", color = skin.muted, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                    Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text("${r.likes}", color = skin.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        if (r.authorName.isNotBlank() && r.authorId.isNotBlank()) {
                            PressBox(onClick = { onOpenAuthor(r.authorId) }, pressedScale = 0.95f) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(1.dp)) {
                                    Text(r.authorName, color = skin.muted, fontSize = 11.sp, maxLines = 1)
                                    SfIcon("chevron.right", tint = skin.muted.copy(alpha = 0.6f), size = 8.dp, strokeWidth = 2.2f)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

// ── 版本更新弹层 / 强制更新 ────────────────────────────────

@Composable
fun UpdateOverlay(info: AppUpdateInfo, forced: Boolean, onDismiss: () -> Unit) {
    val skin = LocalSkin.current
    val uriHandler = LocalUriHandler.current
    val notes = remember(info.notes) { info.notes.ifEmpty { listOf("修复已知问题，优化使用体验") } }
    fun openUpdate() {
        val url = info.androidUrl.ifBlank { info.iosUrl }
        if (url.isNotBlank()) try { uriHandler.openUri(url) } catch (_: Exception) {}
        if (!forced) onDismiss()
    }

    if (forced) {
        SkinBackground {
            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 18.dp).padding(vertical = 24.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Image(painterResource(R.mipmap.ic_launcher), contentDescription = "灼记", contentScale = ContentScale.Crop, modifier = Modifier.size(60.dp).clip(RoundedCornerShape(17.dp)))
                Text("灼记", color = skin.ink, fontSize = 22.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif, letterSpacing = 2.sp, modifier = Modifier.padding(top = 11.dp))
                Text("需要更新后才能继续", color = skin.ink, fontSize = 25.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 18.dp))
                Text(
                    "当前版本 v${AuthStore.appVersion} 已停止支持，请先更新到 v${info.latest}。你的账号、菜谱和照片都会保留。",
                    color = skin.muted, fontSize = 13.sp, lineHeight = 20.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 8.dp)
                )
                Column(Modifier.fillMaxWidth().padding(top = 18.dp).softCard(skin, 22.dp, shadow = true).padding(15.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text("v${info.latest}", color = skin.ink, fontSize = 20.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif, modifier = Modifier.weight(1f))
                        Box(Modifier.height(21.dp).background(skin.accentSoft, CircleShape).padding(horizontal = 8.dp), contentAlignment = Alignment.Center) {
                            Text("强制更新", color = skin.accent, fontSize = 10.5.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                    notes.forEach { n ->
                        Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Box(Modifier.padding(top = 6.dp).size(4.dp).background(skin.accent, CircleShape))
                            Text(n, color = skin.ink.copy(alpha = 0.86f), fontSize = 13.sp, lineHeight = 20.sp)
                        }
                    }
                }
                PrimaryButton(text = "立即更新", onClick = { openUpdate() }, modifier = Modifier.fillMaxWidth().padding(top = 18.dp), height = 48.dp, radius = 14.dp, fontSize = 15, skin = skin)
                Text("强制更新不可跳过，更新完成后会自动重启应用", color = skin.muted, fontSize = 11.5.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 14.dp))
            }
        }
    } else {
        Box(Modifier.fillMaxSize()) {
            Box(
                Modifier.matchParentSize().background(Color.Black.copy(alpha = 0.42f))
                    .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { onDismiss() }
            )
            Column(
                Modifier.align(Alignment.BottomCenter).fillMaxWidth()
                    .background(skin.card, RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp))
                    .padding(horizontal = 18.dp).padding(top = 10.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                Box(Modifier.align(Alignment.CenterHorizontally).width(38.dp).height(4.dp).background(skin.line, CircleShape))
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Image(painterResource(R.mipmap.ic_launcher), contentDescription = "灼记", contentScale = ContentScale.Crop, modifier = Modifier.size(46.dp).clip(RoundedCornerShape(13.dp)))
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text("发现新版本", color = skin.ink, fontSize = 22.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                            Box(Modifier.height(21.dp).background(skin.accentSoft, CircleShape).padding(horizontal = 8.dp), contentAlignment = Alignment.Center) {
                                Text("更新", color = skin.accent, fontSize = 10.5.sp, fontWeight = FontWeight.Bold)
                            }
                            Text("v${info.latest}", color = skin.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
                Column(Modifier.fillMaxWidth().softCard(skin, 18.dp, shadow = true).padding(13.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("本次更新", color = skin.muted, fontSize = 10.5.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
                    notes.forEach { n ->
                        Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Box(Modifier.padding(top = 6.dp).size(4.dp).background(skin.accent, CircleShape))
                            Text(n, color = skin.ink.copy(alpha = 0.86f), fontSize = 13.sp, lineHeight = 20.sp)
                        }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    PressBox(onClick = onDismiss, modifier = Modifier.weight(1f), pressedScale = 0.985f) {
                        Box(Modifier.height(46.dp).background(skin.card, RoundedCornerShape(14.dp)).border(1.dp, skin.line, RoundedCornerShape(14.dp)), contentAlignment = Alignment.Center) {
                            Text("稍后再说", color = skin.ink, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                    PrimaryButton(text = "立即更新", onClick = { openUpdate() }, modifier = Modifier.weight(1f), height = 46.dp, radius = 14.dp, fontSize = 15, skin = skin)
                }
                Text("点击更新后会打开下载页，安装新版后重启即可", color = skin.muted, fontSize = 11.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
            }
        }
    }
}

private fun enc(id: String): String = java.net.URLEncoder.encode(id, "UTF-8").replace("+", "%20")