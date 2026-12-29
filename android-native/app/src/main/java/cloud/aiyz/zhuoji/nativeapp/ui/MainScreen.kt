package cloud.aiyz.zhuoji.nativeapp.ui

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.ui.zIndex
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cloud.aiyz.zhuoji.nativeapp.data.*
import coil.compose.AsyncImage
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject

private fun withinWindow(startAt: Double, endAt: Double): Boolean {
    val now = System.currentTimeMillis().toDouble()
    if (startAt > 0 && now < startAt) return false
    if (endAt > 0 && now > endAt) return false
    return true
}

@Composable
fun MainScreen(
    onOpenDetail: (Recipe) -> Unit,
    onOpenProfile: () -> Unit,
    onOpenEditor: (RecipeDraft) -> Unit,
    onOpenScan: () -> Unit,
    onOpenNotifications: () -> Unit = {},
    onOpenUser: (String) -> Unit = {},
    reloadKey: Int = 0
) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    val ctx = LocalContext.current
    var tab by remember { mutableStateOf(0) }
    var all by remember { mutableStateOf<List<Recipe>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var selectedTagMine by remember { mutableStateOf("") }
    var selectedTagSquare by remember { mutableStateOf("") }
    var searchOpen by remember { mutableStateOf(false) }
    var siteConfig by remember { mutableStateOf<SiteConfig?>(null) }
    var notice by remember { mutableStateOf<NoticeItem?>(null) }
    var activity by remember { mutableStateOf<SiteActivity?>(null) }
    var cardsShown by remember { mutableStateOf(false) }
    var visitedTabs by remember { mutableStateOf(setOf(0)) }
    var squareCategoryOpen by remember { mutableStateOf(false) }
    val uriHandler = LocalUriHandler.current
    val mineListState = rememberLazyListState()
    val squareListState = rememberLazyListState()

    suspend fun load() {
        try {
            val res = Api.get("/api/recipes")
            all = res.arr("recipes").objs().map(::parseRecipe)
            error = ""
        } catch (e: ApiException) { error = e.message ?: "菜谱加载失败" }
        catch (e: kotlinx.coroutines.CancellationException) { throw e }
        catch (e: Exception) { error = "菜谱加载失败，检查一下网络" }
        finally { loading = false }
    }

    LaunchedEffect(Unit) {
        scope.launch {
            try {
                val n = parseNotice(Api.get("/api/notice").optJSONObject("notice"))
                if (n != null) notice = n
            } catch (_: Exception) {}
            try {
                val cfg = parseSiteConfig(Api.get("/api/site/config").optJSONObject("siteConfig"))
                siteConfig = cfg
                val act = cfg?.activity
                if (act != null && act.enabled && (act.title.isNotBlank() || act.text.isNotBlank()) && withinWindow(act.startAt, act.endAt)) {
                    val prefs = ctx.getSharedPreferences("zhuoji_native", 0)
                    val seen = prefs.getString("activitySeen", "") ?: ""
                    if (!act.once || seen != act.id) activity = act
                }
            } catch (_: Exception) {}
        }
        load()
        AuthStore.refreshUnread()
        delay(30)
        cardsShown = true
    }
    suspend fun refreshSiteConfig() {
        try {
            val cfg = parseSiteConfig(Api.get("/api/site/config").optJSONObject("siteConfig"))
            if (cfg != null) siteConfig = cfg
        } catch (_: Exception) {}
    }
    LaunchedEffect(tab) {
        if (!visitedTabs.contains(tab)) visitedTabs = visitedTabs + tab
        if (tab == 1) refreshSiteConfig()
    }
    LaunchedEffect(reloadKey) { if (reloadKey > 0) load() }
    LaunchedEffect(Unit) {
        while (true) {
            delay(3000)
            if (tab == 1) {
                load()
                refreshSiteConfig()
            }
            AuthStore.refreshUnread()
        }
    }

    val myId = AuthStore.user?.id ?: ""
    val mine = remember(all, myId) { all.filter { it.authorId == myId } }
    val square = remember(all, myId) { all.filter { it.authorId != myId } }
    val activeScope = if (tab == 0) 0 else 1

    Box(Modifier.fillMaxSize()) {
        SkinBackground {
            Box(Modifier.fillMaxSize()) {
                // 我的菜谱
                if (visitedTabs.contains(0)) RecipeListPage(
                    scope = 0,
                    active = tab == 0,
                    show = tab == 0,
                    mineCount = mine.size,
                    squareCount = square.size,
                    all = all,
                    pool = mine,
                    loading = loading,
                    error = error,
                    selectedTag = selectedTagMine,
                    onSelectTag = { selectedTagMine = if (selectedTagMine == it) "" else it },
                    cardsShown = cardsShown,
                    siteConfig = siteConfig,
                    listState = mineListState,
                    onRetry = { scope.launch { loading = true; load() } },
                    onOpenScan = onOpenScan,
                    onOpenEditor = { onOpenEditor(RecipeDraft()) },
                    onOpenDetail = onOpenDetail,
                    onOpenProfile = onOpenProfile,
                    onOpenNotifications = onOpenNotifications,
                    onOpenUser = onOpenUser,
                    unread = AuthStore.unread,
                    onGoSquare = { tab = 1 },
                    onOpenRecipeById = { id -> all.firstOrNull { it.id == id }?.let(onOpenDetail) },
                    onOpenUrl = { if (it.startsWith("http://") || it.startsWith("https://")) uriHandler.openUri(it) },
                    onRefresh = { load() }
                )
                // 广场
                if (visitedTabs.contains(1)) RecipeListPage(
                    scope = 1,
                    active = tab == 1,
                    show = tab == 1,
                    mineCount = mine.size,
                    squareCount = square.size,
                    all = all,
                    pool = square,
                    loading = loading,
                    error = error,
                    selectedTag = selectedTagSquare,
                    onSelectTag = { selectedTagSquare = if (selectedTagSquare == it) "" else it },
                    cardsShown = cardsShown,
                    siteConfig = siteConfig,
                    listState = squareListState,
                    onRetry = { scope.launch { loading = true; load() } },
                    onOpenScan = onOpenScan,
                    onOpenEditor = { onOpenEditor(RecipeDraft()) },
                    onOpenDetail = onOpenDetail,
                    onOpenProfile = onOpenProfile,
                    onOpenNotifications = onOpenNotifications,
                    onOpenUser = onOpenUser,
                    unread = AuthStore.unread,
                    onGoSquare = { tab = 1 },
                    onOpenRecipeById = { id -> all.firstOrNull { it.id == id }?.let(onOpenDetail) },
                    onOpenUrl = { if (it.startsWith("http://") || it.startsWith("https://")) uriHandler.openUri(it) },
                    onRefresh = { load() },
                    onCategoryActiveChange = { squareCategoryOpen = it }
                )

                // 底栏胶囊 + 搜索圆钮（搜索打开、或广场点进分类时隐藏）
                if (!searchOpen && !(tab == 1 && squareCategoryOpen)) {
                    WxDock(
                        active = activeScope,
                        onSelect = { tab = it },
                        onSearch = { searchOpen = true },
                        modifier = Modifier.align(Alignment.BottomCenter).zIndex(2f)
                    )
                }
            }

            if (searchOpen) {
                Box(Modifier.fillMaxSize().zIndex(3f)) {
                SearchOverlay(
                    initialScope = activeScope,
                    all = all,
                    myId = myId,
                    reloadKey = reloadKey,
                    onClose = { searchOpen = false },
                    // 对齐 iOS：搜索进详情后返回仍留在搜索页（保留搜索范围和结果），由 Detail 覆盖在上面
                    onOpenRecipe = { r -> onOpenDetail(r) }
                )
                }
            }
        }

        notice?.let { n ->
            NoticeSheet(n, skin, onConfirm = {
                val id = n.id
                notice = null
                scope.launch { try { Api.post("/api/notice/seen", JSONObject().put("id", id)) } catch (_: Exception) {} }
            })
        }
        activity?.let { act ->
            ActivitySheet(act, skin, onConfirm = {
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
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun RecipeListPage(
    scope: Int,
    active: Boolean,
    show: Boolean,
    mineCount: Int,
    squareCount: Int,
    all: List<Recipe>,
    pool: List<Recipe>,
    loading: Boolean,
    error: String,
    selectedTag: String,
    onSelectTag: (String) -> Unit,
    cardsShown: Boolean,
    siteConfig: SiteConfig?,
    listState: androidx.compose.foundation.lazy.LazyListState,
    onRetry: () -> Unit,
    onOpenScan: () -> Unit,
    onOpenEditor: () -> Unit,
    onOpenDetail: (Recipe) -> Unit,
    onOpenProfile: () -> Unit,
    onOpenNotifications: () -> Unit,
    onOpenUser: (String) -> Unit,
    unread: Int,
    onGoSquare: () -> Unit,
    onOpenRecipeById: (String) -> Unit,
    onOpenUrl: (String) -> Unit,
    onRefresh: suspend () -> Unit,
    onCategoryActiveChange: (Boolean) -> Unit = {}
) {
    val skin = LocalSkin.current
    val pageScope = rememberCoroutineScope()
    var refreshing by remember { mutableStateOf(false) }
    var activitySlide by remember { mutableStateOf<CarouselSlide?>(null) }
    var activeCategory by remember { mutableStateOf<RecipeCategory.Tile?>(null) }
    var categorySub by remember { mutableStateOf("") }
    LaunchedEffect(scope == 1, activeCategory != null) {
        if (scope == 1) onCategoryActiveChange(activeCategory != null)
    }
    val anim by animateFloatAsState(
        targetValue = if (active) 1f else 0f,
        animationSpec = tween(260, easing = CubicBezierEasing(0.25f, 0.8f, 0.25f, 1f)),
        label = "pageFade"
    )
    val dx = (1f - anim) * (if (active) 10f else -10f)
    val tagList = remember(pool) {
        val counts = mutableMapOf<String, Int>()
        pool.forEach { r -> r.tags.filter { it.isNotBlank() }.forEach { counts[it] = (counts[it] ?: 0) + 1 } }
        counts.entries.sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key }).take(12).map { it.key }
    }
    val categoryRows = remember(pool, activeCategory, categorySub) {
        val cat = activeCategory
        if (scope == 1 && cat != null) pool.filter { r -> if (categorySub.isNotBlank()) r.tags.contains(categorySub) else cat.tags.any { r.tags.contains(it) } } else emptyList()
    }
    val filtered = remember(pool, selectedTag, activeCategory, categorySub) {
        if (scope == 1 && activeCategory != null) categoryRows
        else if (selectedTag.isBlank()) pool else pool.filter { it.tags.contains(selectedTag) }
    }
    val rec = siteConfig?.recommend?.takeIf { it.enabled && withinWindow(it.startAt, it.endAt) && (it.title.isNotBlank() || it.text.isNotBlank()) }

    Box(
        Modifier.fillMaxSize()
            .zIndex(if (show) 1f else 0f)
            .alpha(if (show) 1f else 0f)
            .graphicsLayer { translationX = dx * density }
    ) {
        PullToRefreshBox(
            isRefreshing = refreshing,
            onRefresh = {
                if (!refreshing) pageScope.launch { refreshing = true; try { onRefresh() } finally { refreshing = false } }
            },
            modifier = Modifier.fillMaxSize()
        ) {
        LazyColumn(
            state = listState,
            modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
            contentPadding = PaddingValues(top = 8.dp, bottom = 108.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            // 顶部标题与按钮（点进分类后隐藏，由分类导航行代替）
            if (!(scope == 1 && activeCategory != null)) item(key = "header") {
                Row(Modifier.fillMaxWidth().padding(top = 2.dp, bottom = 2.dp), verticalAlignment = Alignment.Top) {
                    Text(
                        if (scope == 0) "我的菜谱" else "广场",
                        color = skin.ink, fontSize = 33.sp, fontWeight = FontWeight.Black,
                        fontFamily = FontFamily.Serif, letterSpacing = (-1).sp, modifier = Modifier.padding(top = 2.dp)
                    )
                    Spacer(Modifier.weight(1f))
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        if (scope == 0) {
                            PressBox(onClick = onOpenScan, modifier = Modifier.size(36.dp), pressedScale = 0.985f) {
                                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                    SfIcon("camera", tint = skin.ink, size = 20.dp, strokeWidth = 1.7f)
                                }
                            }
                            PressBox(onClick = onOpenEditor, modifier = Modifier.size(36.dp), pressedScale = 0.985f) {
                                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                    SfIcon("plus", tint = skin.ink, size = 21.dp, strokeWidth = 2f)
                                }
                            }
                        }
                        PressBox(onClick = onOpenNotifications, modifier = Modifier.size(36.dp), pressedScale = 0.94f) {
                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                SfIcon("bell", tint = skin.ink, size = 20.dp, strokeWidth = 1.8f)
                                if (unread > 0) {
                                    Box(
                                        Modifier.align(Alignment.TopEnd).padding(top = 2.dp, end = 1.dp)
                                            .heightIn(min = 17.dp).widthIn(min = 17.dp)
                                            .background(skin.danger, CircleShape)
                                            .padding(horizontal = 4.dp),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(if (unread > 99) "99+" else "$unread", color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        }
                        PressBox(onClick = onOpenProfile, modifier = Modifier.size(34.dp), pressedScale = 0.94f) {
                            AvatarCircle(user = AuthStore.user, size = 34.dp)
                        }
                    }
                }
            }

            // 推荐位（仅我的菜谱）
            if (scope == 0 && rec != null) {
                item(key = "recommend") {
                    PressBox(
                        onClick = {
                            val type = rec.actionType.ifBlank { "none" }
                            if (type == "recipe") onOpenRecipeById(rec.actionValue)
                            else if (type == "square") onGoSquare()
                            else if (type == "url") onOpenUrl(rec.actionValue.trim())
                        },
                        modifier = Modifier.fillMaxWidth().padding(bottom = 2.dp),
                        pressedScale = 0.985f
                    ) {
                        Row(Modifier.fillMaxWidth().softCard(skin, shadow = true).padding(14.dp), verticalAlignment = Alignment.Top) {
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text("推荐", color = skin.accent, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                                if (rec.title.isNotBlank()) Text(rec.title, color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                                if (rec.text.isNotBlank()) Text(rec.text, color = skin.muted, fontSize = 12.sp, lineHeight = 17.sp, maxLines = 3, overflow = TextOverflow.Ellipsis)
                            }
                            if (rec.actionType.ifBlank { "none" } != "none") {
                                Box(Modifier.padding(start = 12.dp, top = 3.dp)) {
                                    SfIcon("chevron.right", tint = skin.accent, size = 12.dp, strokeWidth = 2.2f)
                                }
                            }
                        }
                    }
                }
            }

            // 广场顶部：活动轮播（后台配置） + 菜品分类两排瓷贴
            if (scope == 1 && all.isNotEmpty() && activeCategory == null) {
                val slides = siteConfig?.carousel.orEmpty().filter { it.enabled }
                if (slides.isNotEmpty()) {
                    item(key = "square-carousel") {
                        SquareCarousel(slides = slides, onOpenSlide = { activitySlide = it })
                    }
                }
                item(key = "square-categories") {
                    SquareCategoryGrid(recipes = pool, onSelect = { activeCategory = it; categorySub = "" })
                }
            }

            // 分类页导航条（点进某个分类后显示）
            if (scope == 1 && activeCategory != null) {
                val cat = activeCategory!!
                item(key = "category-nav") {
                    Row(Modifier.fillMaxWidth().padding(top = 2.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        PressBox(onClick = { activeCategory = null; categorySub = "" }, pressedScale = 0.96f) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text("‹", color = skin.ink, fontSize = 22.sp, fontWeight = FontWeight.Medium)
                                Text("广场", color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                            }
                        }
                        Text(cat.title, color = skin.ink, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, fontFamily = FontFamily.Serif)
                        Spacer(Modifier.weight(1f))
                        Text("${filtered.size} 道", color = skin.muted, fontSize = 12.sp)
                    }
                }
                if (cat.tags.size > 1) {
                    item(key = "category-sub") {
                        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            val options = listOf("" to "全部") + cat.tags.map { it to it }
                            options.forEach { (value, label) ->
                                val on = categorySub == value
                                val total = if (value.isBlank()) pool.count { r -> cat.tags.any { r.tags.contains(it) } } else pool.count { r -> r.tags.contains(value) }
                                PressBox(onClick = { categorySub = value }, pressedScale = 0.96f) {
                                    Box(
                                        Modifier.height(32.dp).background(if (on) skin.accent else skin.card, CircleShape)
                                            .border(1.dp, if (on) Color.Transparent else skin.line, CircleShape)
                                            .padding(horizontal = 13.dp),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text("$label $total", color = if (on) Color.White else skin.ink, fontSize = 13.sp, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal)
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // 标签筛选（仅我的菜谱）
            if (scope == 0 && tagList.isNotEmpty()) {
                item(key = "tags") {
                    Row(
                        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(vertical = 1.dp, horizontal = 0.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        tagList.forEach { tag ->
                            val on = selectedTag == tag
                            PressBox(onClick = { onSelectTag(tag) }, pressedScale = 0.96f) {
                                Box(
                                    Modifier.height(32.dp)
                                        .background(if (on) skin.accent else skin.card, CircleShape)
                                        .border(1.dp, if (on) Color.Transparent else skin.line, CircleShape)
                                        .padding(horizontal = 13.dp),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(tag, color = if (on) Color.White else skin.ink, fontSize = 13.sp, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal)
                                }
                            }
                        }
                    }
                }
            }

            // 列表内容
            when {
                loading && all.isEmpty() -> item(key = "loading") {
                    Column(Modifier.fillMaxWidth().padding(top = 60.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp, modifier = Modifier.size(28.dp))
                        Text("正在加载菜谱…", color = skin.muted, fontSize = 13.sp, modifier = Modifier.padding(top = 12.dp))
                    }
                }
                all.isEmpty() && error.isNotEmpty() -> item(key = "error") {
                    Column(Modifier.fillMaxWidth().padding(top = 50.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(error, color = skin.ink, fontSize = 15.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(bottom = 14.dp))
                        PressBox(onClick = onRetry, pressedScale = 0.985f) {
                            Box(Modifier.height(42.dp).background(skin.accent, RoundedCornerShape(12.dp)).padding(horizontal = 24.dp), contentAlignment = Alignment.Center) {
                                Text("重试", color = skin.onAccent, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }
                filtered.isEmpty() -> item(key = "empty") {
                    Column(Modifier.fillMaxWidth().padding(top = 60.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
                        Text(
                            if (scope == 0 && mineCount == 0) "你还没有加过菜谱" else if (scope == 1 && squareCount == 0) "广场还没有新菜谱" else if (scope == 1 && activeCategory != null) "这个分类下暂时没有菜谱" else if (selectedTag.isEmpty()) "没有找到这个分类的菜谱" else "没有找到「$selectedTag」的菜谱",
                            color = skin.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold
                        )
                        if (scope == 0 && mineCount == 0) {
                            PressBox(onClick = onOpenScan, pressedScale = 0.985f) {
                                Row(
                                    Modifier.height(42.dp).background(skin.accent, RoundedCornerShape(12.dp)).padding(horizontal = 18.dp),
                                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    SfIcon("sparkles", tint = skin.onAccent, size = 14.dp, strokeWidth = 1.6f)
                                    Text("识别一张配方", color = skin.onAccent, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                }
                            }
                            PressBox(onClick = onOpenEditor, pressedScale = 0.985f) {
                                Box(
                                    Modifier.height(42.dp).background(skin.card, RoundedCornerShape(12.dp)).border(1.dp, skin.line, RoundedCornerShape(12.dp)).padding(horizontal = 18.dp),
                                    contentAlignment = Alignment.Center
                                ) { Text("手动新建", color = skin.ink, fontSize = 14.sp, fontWeight = FontWeight.Medium) }
                            }
                        } else {
                            PressBox(onClick = { if (scope == 1) { activeCategory = null } else { onSelectTag(selectedTag) } }, pressedScale = 0.985f) {
                                Box(
                                    Modifier.height(40.dp).background(skin.card, CircleShape).border(1.dp, skin.line, CircleShape).padding(horizontal = 16.dp),
                                    contentAlignment = Alignment.Center
                                ) { Text("看全部菜谱", color = skin.ink, fontSize = 14.sp, fontWeight = FontWeight.Medium) }
                            }
                        }
                    }
                }
                else -> itemsIndexed(filtered, key = { index, r -> r.id.ifEmpty { index.toString() } }) { index, recipe ->
                    val a by animateFloatAsState(
                        targetValue = if (cardsShown) 1f else 0f,
                        animationSpec = tween(durationMillis = 260, delayMillis = minOf(index, 5) * 35),
                        label = "cardIn"
                    )
                    PressBox(onClick = { onOpenDetail(recipe) }, modifier = Modifier.fillMaxWidth().padding(bottom = 2.dp), pressedScale = 0.985f) {
                        Box(Modifier.fillMaxWidth().alpha(a).graphicsLayer { translationY = (1f - a) * 8 * density }) {
                            RecipeCardView(
                                recipe = recipe,
                                authorId = AuthStore.user?.id ?: "",
                                onTapAuthor = if (scope == 1 && recipe.authorId.isNotBlank()) ({ onOpenUser(recipe.authorId) }) else null
                            )
                        }
                    }
                }
            }
        }
        }
        if (!show) {
            Box(
                Modifier.matchParentSize().clickable(
                    interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() },
                    indication = null
                ) {}
            )
        }
        activitySlide?.let { slide ->
            ActivityDetailDialog(slide = slide, onDismiss = { activitySlide = null })
        }
    }
}

@Composable
private fun WxDock(active: Int, onSelect: (Int) -> Unit, onSearch: () -> Unit, modifier: Modifier = Modifier) {
    val skin = LocalSkin.current
    val pillX by animateDpAsState(
        targetValue = if (active == 0) 0.dp else 89.9.dp,
        animationSpec = tween(260, easing = CubicBezierEasing(0.25f, 0.85f, 0.3f, 1f)),
        label = "dockPill"
    )
    val dockShape = CircleShape
    Row(
        modifier.fillMaxWidth().padding(horizontal = 22.dp).padding(bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            Modifier.width(187.4.dp).height(61.3.dp)
                .shadow(11.dp, dockShape, ambientColor = Color.Black.copy(alpha = 0.12f), spotColor = Color.Black.copy(alpha = 0.12f))
                .glassBackground(skin, dockShape)
                .border(0.6.dp, skin.dockStroke, dockShape)
                .padding(3.8.dp)
        ) {
            Box(Modifier.offset(x = pillX).width(89.9.dp).height(53.7.dp).background(skin.liquid, dockShape))
            Row(Modifier.fillMaxSize()) {
                DockTab(
                    label = "菜谱", icon = "books.vertical.fill", iconSize = 20.dp,
                    active = active == 0, modifier = Modifier.width(89.9.dp).height(53.7.dp)
                ) { onSelect(0) }
                DockTab(
                    label = "广场", icon = "square.grid.2x2.fill", iconSize = 18.dp,
                    active = active == 1, modifier = Modifier.width(89.9.dp).height(53.7.dp)
                ) { onSelect(1) }
            }
        }
        Spacer(Modifier.weight(1f))
        PressBox(
            onClick = onSearch,
            modifier = Modifier.size(61.3.dp)
                .shadow(11.dp, CircleShape, ambientColor = Color.Black.copy(alpha = 0.12f), spotColor = Color.Black.copy(alpha = 0.12f)),
            pressedScale = 0.95f
        ) {
            Box(
                Modifier.fillMaxSize().glassBackground(skin, CircleShape).border(0.6.dp, skin.dockStroke, CircleShape),
                contentAlignment = Alignment.Center
            ) {
                SfIcon("magnifyingglass", tint = skin.ink, size = 23.dp, strokeWidth = 2.3f)
            }
        }
    }
}

@Composable
private fun DockTab(
    label: String,
    icon: String,
    iconSize: androidx.compose.ui.unit.Dp,
    active: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    val skin = LocalSkin.current
    PressBox(onClick = onClick, modifier = modifier, pressedScale = 0.96f) {
        Column(
            Modifier.fillMaxSize(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterVertically)
        ) {
            val iconScale by animateFloatAsState(if (active) 1f else 0.95f, tween(260), label = "dockIcon")
            Box(Modifier.graphicsLayer { scaleX = iconScale; scaleY = iconScale }) {
                SfIcon(icon, tint = if (active) skin.ink else skin.muted, size = iconSize, strokeWidth = if (active) 2.2f else 1.7f)
            }
            Text(label, color = if (active) skin.ink else skin.muted, fontSize = 12.sp, fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium)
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
        Text(
            user?.initial ?: "我",
            color = if (size > 50.dp) skin.accent else skin.ink.copy(alpha = 0.65f),
            fontSize = (size.value * (if (size > 50.dp) 0.4f else 0.41f)).sp,
            fontWeight = if (size > 50.dp) FontWeight.Bold else FontWeight.SemiBold,
            fontFamily = FontFamily.Serif
        )
        if (url != null) {
            AsyncImage(model = url, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        }
    }
}

@Composable
fun CoverView(coverId: String?, title: String, size: androidx.compose.ui.unit.Dp = 88.dp, radius: androidx.compose.ui.unit.Dp = 14.dp, skin: Skin = LocalSkin.current) {
    val url = Api.photoUrl(coverId, thumb = true)
    Box(
        Modifier.size(size).clip(RoundedCornerShape(radius)).background(skin.deep),
        contentAlignment = Alignment.Center
    ) {
        Text(
            title.take(1).ifEmpty { "灼" },
            color = skin.muted,
            fontSize = maxOf(18f, minOf(size.value, size.value) * 0.38f).sp,
            fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif
        )
        if (url != null) {
            AsyncImage(model = url, contentDescription = title, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        }
    }
}

@Composable
fun RecipeCardView(recipe: Recipe, authorId: String, skin: Skin = LocalSkin.current, onTapAuthor: (() -> Unit)? = null) {
    Row(
        Modifier.fillMaxWidth().softCard(skin, shadow = true).padding(10.dp),
        verticalAlignment = Alignment.Top
    ) {
        CoverView(recipe.coverId, recipe.title, size = 88.dp, radius = 14.dp, skin = skin)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f).heightIn(min = 88.dp)) {
            Text(
                recipe.title, color = skin.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold,
                lineHeight = 22.sp, maxLines = 2, overflow = TextOverflow.Ellipsis
            )
            Row(Modifier.padding(top = 5.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (recipe.time.isNotBlank()) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                        SfIcon("clock", tint = skin.muted, size = 12.dp, strokeWidth = 1.7f)
                        Text(recipe.time.timeText(), color = skin.muted, fontSize = 12.sp, maxLines = 1)
                    }
                }
                if (recipe.servings.isNotBlank()) {
                    Text(recipe.servings, color = skin.accent, fontSize = 12.sp, maxLines = 1)
                }
            }
            Spacer(Modifier.weight(1f))
            Row(Modifier.fillMaxWidth().padding(top = 5.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (recipe.steps.isNotEmpty()) {
                    Text("${recipe.steps.size} 步", color = skin.muted, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                }
                if (recipe.ingredients.isNotEmpty()) {
                    Text("${recipe.ingredients.size} 种食材", color = skin.muted, fontSize = 12.sp)
                }
                Spacer(Modifier.weight(1f))
                if (recipe.authorName.isNotEmpty()) {
                    if (onTapAuthor != null) {
                        PressBox(onClick = onTapAuthor, pressedScale = 0.95f) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(recipe.authorName, color = skin.muted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                SfIcon("chevron.right", tint = skin.muted.copy(alpha = 0.5f), size = 9.dp, strokeWidth = 2f)
                            }
                        }
                    } else {
                        Text(recipe.authorName, color = skin.muted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SearchOverlay(
    initialScope: Int,
    all: List<Recipe>,
    myId: String,
    reloadKey: Int,
    onClose: () -> Unit,
    onOpenRecipe: (Recipe) -> Unit
) {
    val uiSkin = LocalSkin.current
    val focusRequester = remember { FocusRequester() }
    val ink = uiSkin.ink
    val muted = uiSkin.muted
    var scope by remember { mutableStateOf(initialScope) }
    var query by remember { mutableStateOf("") }
    var list by remember { mutableStateOf(all) }
    var loading by remember { mutableStateOf(all.isEmpty()) }
    suspend fun loadList() {
        try {
            val res = Api.get("/api/recipes")
            list = res.arr("recipes").objs().map(::parseRecipe)
        } catch (_: Exception) {}
        loading = false
    }
    LaunchedEffect(Unit) {
        loadList()
        kotlinx.coroutines.delay(80)
        try { focusRequester.requestFocus() } catch (_: Exception) {}
    }
    LaunchedEffect(reloadKey) { if (reloadKey > 0) loadList() }
    val mine = remember(list, myId) { list.filter { it.authorId == myId } }
    val square = remember(list, myId) { list.filter { it.authorId != myId } }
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

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            // 顶部搜索框 + 取消
            Row(
                Modifier.fillMaxWidth().padding(start = 18.dp, end = 18.dp, top = 10.dp, bottom = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Row(
                    Modifier.weight(1f).height(44.dp).background(uiSkin.deep, CircleShape).padding(horizontal = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    SfIcon("magnifyingglass", tint = muted, size = 17.dp, strokeWidth = 2.1f)
                    BasicTextField(
                        value = query, onValueChange = { query = it }, singleLine = true,
                        textStyle = TextStyle(color = ink, fontSize = 16.sp),
                        cursorBrush = SolidColor(uiSkin.accent),
                        modifier = Modifier.weight(1f).focusRequester(focusRequester),
                        decorationBox = { inner ->
                            Box(contentAlignment = Alignment.CenterStart) {
                                if (query.isEmpty()) Text("搜菜名、食材、做法", color = muted.copy(alpha = 0.8f), fontSize = 16.sp)
                                inner()
                            }
                        }
                    )
                    if (query.isNotEmpty()) {
                        PressBox(onClick = { query = "" }, modifier = Modifier.size(24.dp), pressedScale = 0.9f) {
                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                SfIcon("xmark.circle.fill", tint = muted.copy(alpha = 0.6f), size = 18.dp, cutout = uiSkin.deep)
                            }
                        }
                    }
                }
                PressBox(onClick = onClose, pressedScale = 0.95f) {
                    Text("取消", color = ink, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                }
            }

            // 我的菜谱 / 广场 切换
            Row(
                Modifier.padding(horizontal = 18.dp).fillMaxWidth().background(uiSkin.deep, RoundedCornerShape(9.dp)).padding(2.dp),
                horizontalArrangement = Arrangement.spacedBy(2.dp)
            ) {
                listOf("我的菜谱 ${mine.size}", "广场 ${square.size}").forEachIndexed { idx, label ->
                    val on = scope == idx
                    PressBox(onClick = { scope = idx }, modifier = Modifier.weight(1f), pressedScale = 0.985f) {
                        Box(
                            Modifier.fillMaxWidth().height(34.dp)
                                .then(if (on) Modifier.shadow(2.dp, RoundedCornerShape(7.dp), ambientColor = Color.Black.copy(alpha = 0.10f), spotColor = Color.Black.copy(alpha = 0.10f)) else Modifier)
                                .background(if (on) uiSkin.card else Color.Transparent, RoundedCornerShape(7.dp)),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(label, color = if (on) ink else muted, fontSize = 13.sp, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Medium)
                        }
                    }
                }
            }

            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 18.dp).padding(bottom = 30.dp)) {
                when {
                    loading && list.isEmpty() -> {
                        Box(Modifier.fillMaxWidth().padding(top = 50.dp), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator(color = uiSkin.accent, strokeWidth = 2.dp, modifier = Modifier.size(26.dp))
                        }
                    }
                    keyword.isEmpty() -> {
                        if (hotTags.isNotEmpty()) {
                            androidx.compose.foundation.layout.FlowRow(
                                modifier = Modifier.padding(top = 14.dp).fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                hotTags.forEach { tag ->
                                    PressBox(onClick = { query = tag }, pressedScale = 0.985f) {
                                        Box(
                                            Modifier.height(36.dp).background(uiSkin.card, CircleShape).border(1.dp, uiSkin.line, CircleShape).padding(horizontal = 14.dp),
                                            contentAlignment = Alignment.Center
                                        ) { Text(tag, color = ink, fontSize = 13.sp) }
                                    }
                                }
                            }
                        }
                    }
                    results.isEmpty() -> {
                        Column(Modifier.fillMaxWidth().padding(top = 54.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text("没有搜到「$query」", color = ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                            if (squareHits > 0) {
                                PressBox(onClick = { scope = 1 }, pressedScale = 0.985f) {
                                    Box(Modifier.height(40.dp).background(uiSkin.card, CircleShape).padding(horizontal = 16.dp), contentAlignment = Alignment.Center) {
                                        Text("广场里有 $squareHits 道，去那边搜", color = ink, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                                    }
                                }
                            }
                        }
                    }
                    else -> {
                        Column(Modifier.padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            results.forEach { r ->
                                PressBox(onClick = { onOpenRecipe(r) }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.985f) {
                                    RecipeCardView(r, myId, uiSkin)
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
private fun NoticeSheet(notice: NoticeItem, skin: Skin, onConfirm: () -> Unit) {
    ZhuSheet(onDismiss = {}) {
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text("公告", color = skin.accent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 2.sp)
            Text(notice.title.ifEmpty { "灼记公告" }, color = skin.ink, fontSize = 24.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
            Text(
                notice.body, color = skin.muted, fontSize = 15.sp, lineHeight = 24.sp,
                modifier = Modifier.fillMaxWidth().heightIn(max = 280.dp).verticalScroll(rememberScrollState())
            )
            PressBox(onClick = onConfirm, pressedScale = 0.985f) {
                Box(Modifier.fillMaxWidth().height(50.dp).background(skin.accent, RoundedCornerShape(15.dp)), contentAlignment = Alignment.Center) {
                    Text("知道了", color = skin.onAccent, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

@Composable
private fun ActivitySheet(act: SiteActivity, skin: Skin, onConfirm: () -> Unit) {
    ZhuSheet(onDismiss = {}) {
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(Modifier.size(40.dp).background(skin.deep, CircleShape), contentAlignment = Alignment.Center) {
                    SfIcon("sparkles", tint = skin.accent, size = 17.dp, strokeWidth = 1.7f)
                }
                Text("活动", color = skin.accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 2.sp)
            }
            if (act.title.isNotBlank()) Text(act.title, color = skin.ink, fontSize = 23.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
            if (act.text.isNotBlank()) {
                Text(
                    act.text, color = skin.muted, fontSize = 15.sp, lineHeight = 24.sp,
                    modifier = Modifier.fillMaxWidth().heightIn(max = 280.dp).verticalScroll(rememberScrollState())
                )
            }
            PressBox(onClick = onConfirm, pressedScale = 0.985f) {
                Box(Modifier.fillMaxWidth().height(50.dp).background(skin.accent, RoundedCornerShape(15.dp)), contentAlignment = Alignment.Center) {
                    Text(act.buttonText.ifEmpty { "知道了" }, color = skin.onAccent, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}