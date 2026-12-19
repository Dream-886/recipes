package cloud.aiyz.zhuoji.nativeapp.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cloud.aiyz.zhuoji.nativeapp.data.*
import coil.compose.AsyncImage
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.net.URLEncoder

private val presetTags = listOf("家常", "快手", "荤菜", "素菜", "汤羹", "主食", "甜品", "凉菜", "早餐", "宴客")

@Composable
fun MainScreen(
    onOpenDetail: (Recipe) -> Unit,
    onOpenProfile: () -> Unit,
    onOpenEditor: (RecipeDraft) -> Unit,
    onOpenScan: () -> Unit
) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    val ctx = LocalContext.current
    var tab by remember { mutableStateOf(0) }
    var all by remember { mutableStateOf<List<Recipe>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var selectedTag by remember { mutableStateOf("") }
    var searchOpen by remember { mutableStateOf(false) }
    var siteConfig by remember { mutableStateOf<SiteConfig?>(null) }
    var notice by remember { mutableStateOf<NoticeItem?>(null) }
    var activity by remember { mutableStateOf<SiteActivity?>(null) }
    var cardsShown by remember { mutableStateOf(false) }
    val uriHandler = LocalUriHandler.current

    suspend fun load() {
        try {
            val res = Api.get("/api/recipes")
            all = res.arr("recipes").objs().map(::parseRecipe)
            error = ""
        } catch (e: ApiException) { error = e.message ?: "菜谱加载失败" }
        catch (e: Exception) { error = "菜谱加载失败，检查一下网络" }
        loading = false
    }

    LaunchedEffect(Unit) {
        scope.launch { AuthStore.reloadSkin() }
        // 启动内容：公告、活动、菜谱
        scope.launch {
            try {
                val n = parseNotice(Api.get("/api/notice").optJSONObject("notice"))
                if (n != null) notice = n
            } catch (_: Exception) {}
            try {
                val cfg = parseSiteConfig(Api.get("/api/site/config").optJSONObject("siteConfig"))
                siteConfig = cfg
                val act = cfg?.activity
                if (act != null && act.enabled && act.title.isNotBlank() || (act != null && act.enabled && act.text.isNotBlank())) {
                    val prefs = ctx.getSharedPreferences("zhuoji_native", 0)
                    val seen = prefs.getString("activitySeen", "") ?: ""
                    if (!act.once || seen != act.id) activity = act
                }
            } catch (_: Exception) {}
        }
        load()
        kotlinx.coroutines.delay(30)
        cardsShown = true
    }

    val myId = AuthStore.user?.id ?: ""
    val mine = remember(all, myId) { all.filter { it.authorId == myId } }
    val square = remember(all, myId) { all.filter { it.authorId != myId } }
    val scopeRecipes = if (tab == 0) mine else square
    val tagList = remember(scopeRecipes) {
        val counts = mutableMapOf<String, Int>()
        scopeRecipes.forEach { r -> r.tags.filter { it.isNotBlank() }.forEach { counts[it] = (counts[it] ?: 0) + 1 } }
        counts.entries.sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key }).take(12).map { it.key }
    }
    val filtered = remember(scopeRecipes, selectedTag) { if (selectedTag.isBlank()) scopeRecipes else scopeRecipes.filter { it.tags.contains(selectedTag) } }

    Box(Modifier.fillMaxSize()) {
        SkinBackground {
            // 页面内容：菜谱 / 广场切换
            AnimatedContent(
                targetState = tab,
                transitionSpec = {
                    val dir = if (targetState > initialState) 1 else -1
                    ((slideInHorizontally(tween(260)) { dir * 40 } + fadeIn(tween(260))) togetherWith (fadeOut(tween(180))))
                },
                label = "tabPages",
                modifier = Modifier.fillMaxSize()
            ) { currentTab ->
                val items = remember(all, myId, selectedTag, currentTab) {
                    val pool = if (currentTab == 0) all.filter { it.authorId == myId } else all.filter { it.authorId != myId }
                    if (selectedTag.isBlank()) pool else pool.filter { it.tags.contains(selectedTag) }
                }
                val tagsForTab = remember(all, myId, currentTab) {
                    val pool = if (currentTab == 0) all.filter { it.authorId == myId } else all.filter { it.authorId != myId }
                    val counts = mutableMapOf<String, Int>()
                    pool.forEach { r -> r.tags.filter { it.isNotBlank() }.forEach { t -> counts[t] = (counts[t] ?: 0) + 1 } }
                    counts.entries.sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key }).take(12).map { it.key }
                }
                LazyColumn(
                    Modifier.fillMaxSize().padding(horizontal = 16.dp),
                    contentPadding = PaddingValues(top = 8.dp, bottom = 112.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    item {
                        Row(Modifier.fillMaxWidth().padding(top = 2.dp), verticalAlignment = Alignment.Top) {
                            Text(if (currentTab == 0) "我的菜谱" else "广场", color = skin.ink, fontSize = 33.sp, fontWeight = FontWeight.Black, fontFamily = FontFamily.Serif, letterSpacing = (-1).sp, modifier = Modifier.padding(top = 2.dp))
                            Spacer(Modifier.weight(1f))
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                if (currentTab == 0) {
                                    PressBox(onClick = onOpenScan, modifier = Modifier.size(36.dp), pressedScale = 0.88f) {
                                        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Icon(Icons.Filled.PhotoCamera, "识别配方", tint = skin.ink, modifier = Modifier.size(20.dp)) }
                                    }
                                    PressBox(onClick = { onOpenEditor(RecipeDraft()) }, modifier = Modifier.size(36.dp), pressedScale = 0.88f) {
                                        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Icon(Icons.Filled.Add, "新建菜谱", tint = skin.ink, modifier = Modifier.size(22.dp)) }
                                    }
                                }
                                PressBox(onClick = onOpenProfile, modifier = Modifier.size(34.dp), pressedScale = 0.92f) {
                                    AvatarCircle(user = AuthStore.user, size = 34.dp)
                                }
                            }
                        }
                    }
                    if (currentTab == 0) {
                        val rec = siteConfig?.recommend?.takeIf { it.enabled && withinWindow(it.startAt, it.endAt) && (it.title.isNotBlank() || it.text.isNotBlank()) }
                        if (rec != null) {
                            item {
                                PressBox(onClick = {
                                    when (rec.actionType) {
                                        "square" -> tab = 1
                                        "url" -> if (rec.actionValue.startsWith("http")) uriHandler.openUri(rec.actionValue)
                                        "recipe" -> all.firstOrNull { it.id == rec.actionValue }?.let(onOpenDetail)
                                    }
                                }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
                                    Column(Modifier.fillMaxWidth().softCard(skin).padding(14.dp)) {
                                        Row(verticalAlignment = Alignment.Top) {
                                            Column(Modifier.weight(1f)) {
                                                Text("推荐", color = skin.accent, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                                                if (rec.title.isNotBlank()) Text(rec.title, color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 4.dp))
                                                if (rec.text.isNotBlank()) Text(rec.text, color = skin.muted, fontSize = 12.sp, lineHeight = 17.sp, maxLines = 3, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 4.dp))
                                            }
                                            if (rec.actionType != "none") Icon(Icons.Filled.KeyboardArrowRight, null, tint = skin.accent, modifier = Modifier.size(18.dp).padding(top = 2.dp))
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if (tagsForTab.isNotEmpty()) {
                        item {
                            Row(Modifier.horizontalScroll(rememberScrollState()).padding(vertical = 1.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                tagsForTab.forEach { tag ->
                                    val on = selectedTag == tag
                                    PressBox(onClick = { selectedTag = if (on) "" else tag }, pressedScale = 0.96f) {
                                        Text(
                                            tag, color = if (on) skin.onAccent else skin.ink, fontSize = 13.sp,
                                            fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal,
                                            modifier = Modifier.height(32.dp).background(if (on) skin.accent else skin.card, CircleShape)
                                                .border(1.dp, if (on) Color.Transparent else skin.line, CircleShape).padding(horizontal = 13.dp, vertical = 7.dp)
                                        )
                                    }
                                }
                            }
                        }
                    }
                    if (loading && all.isEmpty()) {
                        item {
                            Column(Modifier.fillMaxWidth().padding(top = 60.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp)
                                Text("正在加载菜谱…", color = skin.muted, fontSize = 13.sp, modifier = Modifier.padding(top = 12.dp))
                            }
                        }
                    } else if (all.isEmpty() && error.isNotEmpty()) {
                        item {
                            Column(Modifier.fillMaxWidth().padding(top = 50.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(error, color = skin.ink, fontSize = 15.sp, modifier = Modifier.padding(bottom = 14.dp))
                                PrimaryButton("重试", onClick = { scope.launch { load() } }, modifier = Modifier.width(130.dp))
                            }
                        }
                    } else if (items.isEmpty()) {
                        item {
                            Column(Modifier.fillMaxWidth().padding(top = 56.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
                                Text(
                                    if (currentTab == 0 && mine.isEmpty()) "你还没有加过菜谱" else if (currentTab == 1 && square.isEmpty()) "广场还没有新菜谱" else "没有找到${if (selectedTag.isBlank()) "这个分类" else "「$selectedTag」"}的菜谱",
                                    color = skin.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold
                                )
                                if (currentTab == 0 && mine.isEmpty()) {
                                    PrimaryButton("识别一张配方", onClick = onOpenScan, modifier = Modifier.width(160.dp))
                                    GhostButton("手动新建", onClick = { onOpenEditor(RecipeDraft()) }, modifier = Modifier.width(160.dp))
                                } else {
                                    GhostButton("看全部菜谱", onClick = { selectedTag = "" }, modifier = Modifier.width(140.dp))
                                }
                            }
                        }
                    } else {
                        itemsIndexed(items) { index, recipe ->
                            val shown = cardsShown || loading
                            PressBox(onClick = { onOpenDetail(recipe) }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.985f) {
                                Box(
                                    Modifier.fillMaxWidth().alpha(if (shown) 1f else 0f).offset(y = if (shown) 0.dp else 8.dp)
                                ) {
                                    RecipeCardView(recipe = recipe, authorId = AuthStore.user?.id ?: "")
                                }
                            }
                        }
                    }
                }
            }

            // 底栏胶囊 + 搜索圆钮
            Row(
                Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(horizontal = 22.dp, vertical = 20.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    Modifier.width(187.dp).height(61.dp).shadow(14.dp, CircleShape, ambientColor = Color.Black.copy(alpha = .2f), spotColor = Color.Black.copy(alpha = .2f))
                        .background(skin.glass, CircleShape).border(1.dp, skin.dockStroke, CircleShape).padding(4.dp)
                ) {
                    val offset by animateDpAsState(if (tab == 0) 0.dp else 89.5.dp, tween(260), label = "dockPill")
                    Box(Modifier.offset(x = offset).width(89.5.dp).height(53.dp).background(skin.liquid, CircleShape))
                    Row(Modifier.fillMaxSize()) {
                        DockTab(label = "菜谱", icon = Icons.Filled.MenuBook, active = tab == 0, modifier = Modifier.weight(1f)) { tab = 0 }
                        DockTab(label = "广场", icon = Icons.Filled.GridView, active = tab == 1, modifier = Modifier.weight(1f)) { tab = 1 }
                    }
                }
                Spacer(Modifier.weight(1f))
                PressBox(onClick = { searchOpen = true }, modifier = Modifier.size(61.dp).shadow(14.dp, CircleShape, ambientColor = Color.Black.copy(alpha = .2f), spotColor = Color.Black.copy(alpha = .2f)), pressedScale = 0.94f) {
                    Box(
                        Modifier.fillMaxSize().background(if (skin.id == "xstyle") skin.accent else skin.glass, CircleShape)
                            .border(1.dp, if (skin.id == "xstyle") Color.Transparent else skin.dockStroke, CircleShape),
                        contentAlignment = Alignment.Center
                    ) { Icon(Icons.Filled.Search, "搜索菜谱", tint = if (skin.id == "xstyle") Color.White else skin.ink, modifier = Modifier.size(24.dp)) }
                }
            }
        }

        // 全屏搜索：从右下角搜索圆钮缩放展开
        AnimatedVisibility(
            visible = searchOpen,
            enter = scaleIn(tween(260), initialScale = 0.94f, transformOrigin = TransformOrigin(1f, 1f)) + fadeIn(tween(260)),
            exit = scaleOut(tween(220), targetScale = 0.96f, transformOrigin = TransformOrigin(1f, 1f)) + fadeOut(tween(200)),
            modifier = Modifier.fillMaxSize()
        ) {
            SearchOverlay(
                initialScope = if (tab == 0) 0 else 1,
                all = all,
                myId = myId,
                onClose = { searchOpen = false },
                onOpenRecipe = { searchOpen = false; onOpenDetail(it) }
            )
        }
    }

    notice?.let { n ->
        NoticeDialog(n, skin, onConfirm = {
            val id = n.id
            notice = null
            scope.launch { try { Api.post("/api/notice/seen", JSONObject().put("id", id)) } catch (_: Exception) {} }
        })
    }
    activity?.let { act ->
        ActivityDialog(act, skin, onConfirm = {
            ctx.getSharedPreferences("zhuoji_native", 0).edit().putString("activitySeen", act.id).apply()
            activity = null
            when (act.actionType) {
                "square" -> tab = 1
                "recipe" -> all.firstOrNull { it.id == act.actionValue }?.let(onOpenDetail)
                "url" -> if (act.actionValue.startsWith("http")) uriHandler.openUri(act.actionValue)
            }
        })
    }
}

private fun withinWindow(startAt: Double, endAt: Double): Boolean {
    val now = System.currentTimeMillis().toDouble()
    if (startAt > 0 && now < startAt) return false
    if (endAt > 0 && now > endAt) return false
    return true
}


@Composable
private fun DockTab(label: String, icon: androidx.compose.ui.graphics.vector.ImageVector, active: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val skin = LocalSkin.current
    PressBox(onClick = onClick, modifier = modifier.fillMaxHeight(), pressedScale = 0.94f) {
        Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            Icon(icon, label, tint = if (active) skin.ink else skin.muted, modifier = Modifier.size(20.dp))
            Text(label, color = if (active) skin.ink else skin.muted, fontSize = 12.sp, fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium, modifier = Modifier.padding(top = 4.dp))
        }
    }
}

@Composable
fun AvatarCircle(user: ApiUser?, size: androidx.compose.ui.unit.Dp = 34.dp) {
    val skin = LocalSkin.current
    val url = Api.avatarUrl(user?.avatar)
    Box(
        Modifier.size(size).clip(CircleShape).background(skin.deep).border(1.dp, skin.line, CircleShape),
        contentAlignment = Alignment.Center
    ) {
        if (url != null) {
            AsyncImage(model = url, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        } else {
            Text(user?.initial ?: "我", color = skin.ink.copy(alpha = 0.68f), fontSize = (size.value * 0.4f).sp, fontWeight = FontWeight.SemiBold, fontFamily = FontFamily.Serif)
        }
    }
}

@Composable
fun CoverView(coverId: String?, title: String, size: androidx.compose.ui.unit.Dp = 88.dp, radius: androidx.compose.ui.unit.Dp = 14.dp, skin: Skin = LocalSkin.current) {
    val url = Api.photoUrl(coverId, thumb = true)
    Box(
        Modifier.size(size).clip(RoundedCornerShape(radius)).background(Brush.linearGradient(listOf(skin.accentSoft, skin.deep))),
        contentAlignment = Alignment.Center
    ) {
        if (url != null) {
            AsyncImage(model = url, contentDescription = title, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        } else {
            Text(title.take(1).ifEmpty { "灼" }, color = skin.ink.copy(alpha = 0.5f), fontSize = (size.value * 0.38f).sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
        }
    }
}

@Composable
fun RecipeCardView(recipe: Recipe, authorId: String, skin: Skin = LocalSkin.current) {
    Row(
        Modifier.fillMaxWidth().softCard(skin).padding(10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        CoverView(recipe.coverId, recipe.title, skin = skin)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f).padding(vertical = 1.dp)) {
            Text(recipe.title, color = skin.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, lineHeight = 22.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Row(Modifier.padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                if (recipe.time.isNotBlank()) {
                    Icon(Icons.Filled.Schedule, null, tint = skin.accent, modifier = Modifier.size(12.dp))
                    Text(recipe.time.timeText(), color = skin.accent, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                }
                if (recipe.servings.isNotBlank()) Text(recipe.servings, color = skin.muted, fontSize = 12.sp)
            }
            Row(Modifier.fillMaxWidth().padding(top = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                val meta = listOfNotNull(recipe.steps.size.takeIf { it > 0 }?.let { "$it 步" }, recipe.ingredients.size.takeIf { it > 0 }?.let { "${it} 种食材" }).joinToString(" · ")
                Text(meta, color = skin.muted, fontSize = 12.sp, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                val author = if (recipe.authorId == authorId) (AuthStore.user?.displayName ?: "我") else recipe.authorName
                if (author.isNotBlank()) Text(author, color = skin.muted, fontSize = 12.sp, maxLines = 1)
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SearchOverlay(initialScope: Int, all: List<Recipe>, myId: String, onClose: () -> Unit, onOpenRecipe: (Recipe) -> Unit) {
    val uiSkin = LocalSkin.current
    val ink = uiSkin.ink
    val muted = uiSkin.muted
    var scope by remember { mutableStateOf(initialScope) }
    var query by remember { mutableStateOf("") }
    val mine = remember(all) { all.filter { it.authorId == myId } }
    val square = remember(all) { all.filter { it.authorId != myId } }
    val pool = if (scope == 0) mine else square
    fun haystack(r: Recipe) = listOf(
        r.title, r.tags.joinToString(" "),
        r.ingredients.joinToString(" ") { "${it.name} ${it.amount}" },
        r.steps.joinToString(" ")
    ).joinToString(" ").lowercase()
    val keyword = query.trim().lowercase()
    val tokens = keyword.split(" ").filter { it.isNotBlank() }
    val results = if (keyword.isBlank()) emptyList() else pool.filter { r -> val h = haystack(r); tokens.all { h.contains(it) } }
    val squareHits = if (scope == 0 && keyword.isNotBlank()) square.count { r -> val h = haystack(r); tokens.all { h.contains(it) } } else 0
    val hotTags = remember(pool) {
        val counts = mutableMapOf<String, Int>()
        pool.forEach { r -> r.tags.filter { it.isNotBlank() }.forEach { t -> counts[t] = (counts[t] ?: 0) + 1 } }
        counts.entries.sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key }).take(8).map { it.key }
    }

    Column(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(uiSkin.bg, uiSkin.bgBottom)))) {
        Row(Modifier.fillMaxWidth().padding(start = 18.dp, end = 18.dp, top = 12.dp, bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Row(
                Modifier.weight(1f).height(44.dp).background(uiSkin.deep, CircleShape).padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Filled.Search, null, tint = muted, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                BasicTextField(
                    value = query, onValueChange = { query = it }, singleLine = true,
                    textStyle = TextStyle(color = ink, fontSize = 15.sp),
                    cursorBrush = SolidColor(uiSkin.accent),
                    modifier = Modifier.weight(1f),
                    decorationBox = { inner ->
                        Box(contentAlignment = Alignment.CenterStart) {
                            if (query.isEmpty()) Text("搜菜名、食材、做法", color = muted, fontSize = 15.sp)
                            inner()
                        }
                    }
                )
                if (query.isNotEmpty()) {
                    PressBox(onClick = { query = "" }, modifier = Modifier.size(24.dp), pressedScale = 0.9f) {
                        Icon(Icons.Filled.Cancel, "清空", tint = uiSkin.muted.copy(alpha = 0.6f), modifier = Modifier.size(18.dp))
                    }
                }
            }
            PressBox(onClick = onClose, modifier = Modifier.padding(start = 10.dp), pressedScale = 0.95f) {
                Text("取消", color = ink, fontSize = 15.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(8.dp))
            }
        }
        Row(Modifier.padding(horizontal = 18.dp).fillMaxWidth().background(uiSkin.deep, RoundedCornerShape(9.dp)).padding(2.dp)) {
            listOf("我的菜谱 ${mine.size}", "广场 ${square.size}").forEachIndexed { idx, label ->
                val on = scope == idx
                PressBox(onClick = { scope = idx }, modifier = Modifier.weight(1f), pressedScale = 0.98f) {
                    Box(
                        Modifier.fillMaxWidth().height(34.dp).background(if (on) uiSkin.card else Color.Transparent, RoundedCornerShape(7.dp)),
                        contentAlignment = Alignment.Center
                    ) { Text(label, color = if (on) ink else muted, fontSize = 13.sp, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal) }
                }
            }
        }
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(18.dp)) {
            when {
                keyword.isBlank() -> {
                    if (hotTags.isNotEmpty()) {
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            hotTags.forEach { tag ->
                                PressBox(onClick = { query = tag }, pressedScale = 0.96f) {
                                    Text(tag, color = ink, fontSize = 13.sp, modifier = Modifier.background(uiSkin.card, CircleShape).border(1.dp, uiSkin.line, CircleShape).padding(horizontal = 14.dp, vertical = 8.dp))
                                }
                            }
                        }
                    }
                }
                results.isEmpty() -> {
                    Column(Modifier.fillMaxWidth().padding(top = 40.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text("没有搜到「$query」", color = ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                        if (squareHits > 0) {
                            Spacer(Modifier.height(10.dp))
                            PressBox(onClick = { scope = 1 }, pressedScale = 0.97f) {
                                Text("广场里有 $squareHits 道相关菜谱，去广场看看", color = uiSkin.accent, fontSize = 13.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(8.dp))
                            }
                        }
                    }
                }
                else -> {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        results.forEach { r -> PressBox(onClick = { onOpenRecipe(r) }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.985f) { RecipeCardView(r, myId, uiSkin) } }
                    }
                }
            }
        }
    }
}

@Composable
private fun NoticeDialog(notice: NoticeItem, skin: Skin, onConfirm: () -> Unit) {
    AlertDialog(
        onDismissRequest = {},
        containerColor = skin.card,
        title = { Column { Text("公告", color = skin.accent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold); Text(notice.title.ifEmpty { "灼记公告" }, color = skin.ink, fontSize = 23.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif, modifier = Modifier.padding(top = 8.dp)) } },
        text = { Text(notice.body, color = skin.muted, fontSize = 15.sp, lineHeight = 22.sp, modifier = Modifier.verticalScroll(rememberScrollState())) },
        confirmButton = { TextButton(onClick = onConfirm) { Text("知道了", color = skin.onAccent, fontWeight = FontWeight.SemiBold, modifier = Modifier.background(skin.accent, RoundedCornerShape(12.dp)).padding(horizontal = 22.dp, vertical = 10.dp)) } }
    )
}

@Composable
private fun ActivityDialog(act: SiteActivity, skin: Skin, onConfirm: () -> Unit) {
    AlertDialog(
        onDismissRequest = {},
        containerColor = skin.card,
        title = { Column { Text("活动", color = skin.accent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold); if (act.title.isNotBlank()) Text(act.title, color = skin.ink, fontSize = 23.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif, modifier = Modifier.padding(top = 8.dp)) } },
        text = { Text(act.text, color = skin.muted, fontSize = 15.sp, lineHeight = 22.sp, modifier = Modifier.verticalScroll(rememberScrollState())) },
        confirmButton = { TextButton(onClick = onConfirm) { Text(act.buttonText.ifEmpty { "知道了" }, color = skin.onAccent, fontWeight = FontWeight.SemiBold, modifier = Modifier.background(skin.accent, RoundedCornerShape(12.dp)).padding(horizontal = 22.dp, vertical = 10.dp)) } }
    )
}
