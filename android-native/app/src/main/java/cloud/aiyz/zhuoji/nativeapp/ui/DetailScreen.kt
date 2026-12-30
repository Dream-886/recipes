package cloud.aiyz.zhuoji.nativeapp.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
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

@Composable
fun DetailScreen(
    recipe: Recipe,
    onBack: () -> Unit,
    onOpenEditor: (RecipeDraft) -> Unit,
    onOpenTimer: (String, Double) -> Unit,
    onOpenShare: (Recipe) -> Unit = {},
    onOpenAuthor: (String) -> Unit = {},
    onChanged: () -> Unit
) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    val myId = AuthStore.user?.id ?: ""
    val canEdit = recipe.authorId == myId || recipe.authorId.isEmpty()
    var working by remember { mutableStateOf(false) }
    var copied by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var showDelete by remember { mutableStateOf(false) }
    var showReport by remember { mutableStateOf(false) }
    var showBlock by remember { mutableStateOf(false) }
    var reporting by remember { mutableStateOf(false) }
    var blocking by remember { mutableStateOf(false) }
    var menuOpen by remember { mutableStateOf(false) }
    var scalingOpen by remember { mutableStateOf(false) }
    var chosenServings by remember { mutableStateOf<Double?>(null) }
    var subOpenIndex by remember { mutableStateOf<Int?>(null) }
    var alertText by remember { mutableStateOf("") }
    var liked by remember(recipe.id) { mutableStateOf(recipe.liked) }
    var likeCount by remember(recipe.id) { mutableStateOf(recipe.likes) }
    var likeBusy by remember { mutableStateOf(false) }
    var author by remember(recipe.authorId) { mutableStateOf<SocialUser?>(null) }
    var authorFollowing by remember(recipe.authorId) { mutableStateOf(false) }
    var authorBusy by remember { mutableStateOf(false) }
    LaunchedEffect(recipe.authorId) {
        if (recipe.authorId.isNotBlank()) {
            try {
                val p = parseSocialProfile(Api.get("/api/users/${recipe.authorId}"))
                author = p.user
                authorFollowing = p.user.isFollowing
            } catch (_: Exception) {}
        }
    }

    val parsedServings = remember(recipe.servings) { Scaling.parseServings(recipe.servings) }
    val scaled = remember(chosenServings, recipe.ingredients, recipe.servings) {
        chosenServings?.let { Scaling.scaleRecipe(recipe.ingredients, recipe.servings, it) }
    }

    fun formatServings(v: Double): String = if (kotlin.math.abs(v - Math.rint(v)) < 0.001) Math.rint(v).toInt().toString() else "%g".format(v)
    fun servingLabel(base: Pair<Double, String>): String {
        val chosen = chosenServings
        if (chosen != null && kotlin.math.abs(chosen - base.first) > 0.001) return "${formatServings(chosen)} 人份（原方 ${base.second}）"
        return recipe.servings
    }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(
                title = "菜谱详情",
                backLabel = "返回",
                onBack = onBack,
                actions = {
                    Box {
                        PressBox(onClick = { menuOpen = true }, modifier = Modifier.size(38.dp), pressedScale = 0.92f) {
                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                SfIcon("ellipsis.circle", tint = skin.accent, size = 23.dp, strokeWidth = 1.7f)
                            }
                        }
                        DropdownMenu(
                            expanded = menuOpen,
                            onDismissRequest = { menuOpen = false },
                            containerColor = skin.card
                        ) {
                            DetailMenuItem("分享", "square.and.arrow.up", skin.ink, skin) {
                                menuOpen = false; onOpenShare(recipe)
                            }
                            if (canEdit) {
                                DetailMenuItem("编辑菜谱", "square.and.pencil", skin.ink, skin) {
                                    menuOpen = false; onOpenEditor(recipe.toDraft())
                                }
                                DetailMenuItem("删除菜谱", "trash", skin.danger, skin) {
                                    menuOpen = false; showDelete = true
                                }
                            } else {
                                DetailMenuItem(
                                    if (copied) "已添加到我的菜谱" else if (working) "正在添加…" else "添加到我的菜谱",
                                    if (copied) "checkmark" else "plus", skin.ink, skin, enabled = !working && !copied
                                ) {
                                    menuOpen = false
                                    if (working || copied) return@DetailMenuItem
                                    working = true; error = ""
                                    scope.launch {
                                        try {
                                            val r = Api.copyRecipe(recipe)
                                            if (r != null) { working = false; copied = true; toast("已添加到我的菜谱"); onChanged() }
                                            else { working = false; error = "添加失败，稍后再试" }
                                        } catch (e: ApiException) { working = false; alertText = e.message ?: "添加失败" }
                                        catch (e: Exception) { working = false; alertText = "添加失败，稍后再试" }
                                    }
                                }
                                DetailMenuItem("举报", "exclamationmark.triangle", skin.ink, skin) {
                                    menuOpen = false; showReport = true
                                }
                                if (recipe.authorId.isNotEmpty()) {
                                    DetailMenuItem("拉黑作者", "hand.raised", skin.ink, skin) {
                                        menuOpen = false; showBlock = true
                                    }
                                }
                            }
                        }
                    }
                }
            )

            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp).padding(bottom = 32.dp),
                verticalArrangement = Arrangement.spacedBy(18.dp)
            ) {
                // 封面
                Box(
                    Modifier.fillMaxWidth().padding(top = 8.dp).height(210.dp)
                        .clip(RoundedCornerShape(22.dp)).background(skin.deep)
                        .border(1.dp, skin.line, RoundedCornerShape(22.dp)),
                    contentAlignment = Alignment.Center
                ) {
                    val cover = recipe.coverId
                    if (cover != null) {
                        val url = Api.photoUrl(cover, thumb = false)
                        if (url != null) {
                            AsyncImage(model = url, contentDescription = recipe.title, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                        } else {
                            Text(recipe.title.take(1), color = skin.muted, fontSize = 72.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
                        }
                    } else {
                        Text(recipe.title.take(1), color = skin.muted, fontSize = 72.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
                    }
                }

                // 标题与元信息
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(recipe.title, color = skin.ink, fontSize = 27.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif, lineHeight = 35.sp)

                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (recipe.servings.isNotBlank()) {
                            val base = parsedServings
                            if (base != null) {
                                PressBox(onClick = { scalingOpen = !scalingOpen }, pressedScale = 0.96f) {
                                    Row(
                                        Modifier.height(28.dp)
                                            .background(skin.card, CircleShape)
                                            .border(1.dp, if (chosenServings == null) skin.line else skin.accent.copy(alpha = 0.4f), CircleShape)
                                            .padding(horizontal = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                                    ) {
                                        val tint = if (chosenServings == null) skin.muted else skin.accent
                                        SfIcon("person.2", tint = tint, size = 12.dp, strokeWidth = 1.7f)
                                        Text(servingLabel(base), color = tint, fontSize = 12.sp, fontWeight = if (chosenServings != null) FontWeight.SemiBold else FontWeight.Normal, maxLines = 1)
                                        SfIcon(if (scalingOpen) "chevron.up" else "chevron.down", tint = tint, size = 10.dp, strokeWidth = 2.2f)
                                    }
                                }
                            } else {
                                MetaChip("person.2", recipe.servings, skin)
                            }
                        }
                        if (recipe.time.isNotBlank()) MetaChip("clock", recipe.time.timeText(), skin)
                        MetaChip("list.number", "${recipe.steps.size} 步", skin)
                    }

                    if (parsedServings != null && scalingOpen) {
                        val baseVal = parsedServings.first
                        val options = setOf(2.0, 4.0, 6.0, baseVal).filter { it >= 1 }.sorted()
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            options.forEach { value ->
                                val active = (chosenServings ?: baseVal) == value
                                PressBox(onClick = { chosenServings = if (value == baseVal) null else value }, pressedScale = 0.96f) {
                                    Box(
                                        Modifier.height(30.dp).background(if (active) skin.accent else skin.card, CircleShape)
                                            .border(1.dp, if (active) Color.Transparent else skin.line, CircleShape)
                                            .padding(horizontal = 11.dp),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text("${formatServings(value)} 人份", color = if (active) Color.White else skin.ink, fontSize = 12.sp, fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal)
                                    }
                                }
                            }
                        }
                    }

                    if (recipe.tags.isNotEmpty()) {
                        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            recipe.tags.forEach { tag ->
                                Box(Modifier.height(26.dp).background(skin.deep, CircleShape).padding(horizontal = 10.dp), contentAlignment = Alignment.Center) {
                                    Text(tag, color = skin.accent, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                                }
                            }
                        }
                    }

                    Row(
                        Modifier.fillMaxWidth().background(skin.card, RoundedCornerShape(16.dp))
                            .border(1.dp, skin.line, RoundedCornerShape(16.dp))
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        PressBox(
                            onClick = { if (recipe.authorId.isNotBlank()) onOpenAuthor(recipe.authorId) },
                            modifier = Modifier.weight(1f),
                            pressedScale = 0.98f
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                                val a = author
                                if (a != null) {
                                    SocialAvatar(a, 38.dp, skin)
                                } else {
                                    Box(
                                        Modifier.size(38.dp).clip(CircleShape).background(skin.deep).border(1.dp, skin.line, CircleShape),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(recipe.authorName.ifBlank { "作" }.take(1), color = skin.accent, fontSize = 15.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
                                    }
                                }
                                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(author?.displayName ?: recipe.authorName.ifBlank { "作者" }, color = skin.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(
                                        author?.let { "@${it.username} · ${it.levelName}" } ?: if (recipe.authorId.isBlank()) "原创菜谱" else "查看主页",
                                        color = skin.muted, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                        }
                        if (recipe.authorId.isNotBlank() && recipe.authorId != myId) {
                            FollowPill(following = authorFollowing, skin = skin) {
                                if (!authorBusy) {
                                    authorBusy = true
                                    scope.launch {
                                        try {
                                            val res = Api.postEmpty("/api/users/${recipe.authorId}/follow")
                                            authorFollowing = res.b("following")
                                        } catch (_: Exception) { toast("操作失败，稍后再试") }
                                        authorBusy = false
                                    }
                                }
                            }
                        }
                        PressBox(onClick = {
                            if (likeBusy) return@PressBox
                            likeBusy = true
                            scope.launch {
                                try {
                                    val res = Api.postEmpty("/api/recipes/${recipe.id}/like")
                                    liked = res.b("liked")
                                    likeCount = res.i("likes")
                                    onChanged()
                                } catch (_: Exception) { toast("操作失败，稍后再试") }
                                likeBusy = false
                            }
                        }, pressedScale = 0.95f) {
                            Row(
                                Modifier.height(28.dp).background(skin.card, CircleShape)
                                    .border(1.dp, if (liked) skin.accent.copy(alpha = 0.4f) else skin.line, CircleShape)
                                    .padding(horizontal = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                SfIcon("heart", tint = if (liked) skin.accent else skin.muted, size = 13.dp, strokeWidth = 1.9f, filled = liked)
                                Text("$likeCount", color = if (liked) skin.accent else skin.muted, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                            }
                        }
                    }
                }

                if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)

                // 食材
                if (recipe.ingredients.isNotEmpty()) {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        SectionTitle("食材", "${recipe.ingredients.size} 种")
                        Column(Modifier.fillMaxWidth().lineCard(skin, 18.dp)) {
                            val sections = IngredientGroup.grouped(recipe.ingredients)
                            sections.forEachIndexed { sectionIdx, section ->
                                Row(
                                    Modifier.fillMaxWidth().padding(start = 14.dp, end = 14.dp, top = 11.dp, bottom = 5.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(section.title, color = skin.accent, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                                    Spacer(Modifier.weight(1f))
                                    Text("${section.items.size} 种", color = skin.muted, fontSize = 11.sp)
                                }
                                section.items.forEachIndexed { pos, entry ->
                                val index = entry.index
                                val item = entry.ingredient
                                val shown = scaled?.ingredients?.getOrNull(index)
                                val amount = shown?.amount ?: item.amount
                                val byTaste = shown?.note == "按口味加"
                                Column {
                                    Row(
                                        Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 11.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Text(item.name, color = skin.ink, fontSize = 15.sp)
                                        Box(Modifier.weight(1f).height(1.dp).background(skin.line))
                                        Text(if (amount.isEmpty()) "—" else amount, color = if (byTaste || amount.isEmpty()) skin.muted else skin.ink, fontSize = 14.sp, maxLines = 1)
                                        if (byTaste) Text("按口味加", color = skin.muted, fontSize = 11.sp)
                                        PressBox(onClick = { subOpenIndex = if (subOpenIndex == index) null else index }, pressedScale = 0.93f) {
                                            Box(Modifier.height(22.dp).background(skin.deep, CircleShape).padding(horizontal = 8.dp), contentAlignment = Alignment.Center) {
                                                Text("换", color = skin.accent, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                            }
                                        }
                                    }
                                    if (subOpenIndex == index) {
                                        val list = Substitutes.find(item.name)
                                        Column(
                                            Modifier.padding(start = 14.dp, end = 14.dp, bottom = 12.dp).fillMaxWidth()
                                                .background(skin.deep.copy(alpha = 0.6f), RoundedCornerShape(12.dp)).padding(10.dp),
                                            verticalArrangement = Arrangement.spacedBy(8.dp)
                                        ) {
                                            if (list.isEmpty()) {
                                                Text("没查到替代", color = skin.muted, fontSize = 12.sp)
                                            } else {
                                                list.forEach { s ->
                                                    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                                            Text("可用 ${s.to} 代替", color = skin.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                                            Box(Modifier.height(20.dp).background(skin.deep, CircleShape).padding(horizontal = 6.dp), contentAlignment = Alignment.Center) {
                                                                Text(s.ratio, color = skin.accent, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                                                            }
                                                            Text(when (s.kind) { "adjust" -> "需要调整"; "omit" -> "可以不放"; else -> "可直接替代" }, color = skin.muted, fontSize = 11.sp)
                                                        }
                                                        if (s.note.isNotEmpty()) Text(s.note, color = skin.muted, fontSize = 12.sp, lineHeight = 17.sp)
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                                if (pos < section.items.size - 1) {
                                    HorizontalDivider(color = skin.line, thickness = 1.dp, modifier = Modifier.padding(start = 14.dp))
                                }
                                }
                                if (sectionIdx < sections.size - 1) {
                                    HorizontalDivider(color = skin.line, thickness = 1.dp)
                                }
                            }
                        }
                        val vague = scaled?.vague
                        if (!vague.isNullOrEmpty()) {
                            Text("${vague.joinToString("、")} 按口味加", color = skin.muted, fontSize = 12.sp)
                        }
                    }
                }

                // 做法
                if (recipe.steps.isNotEmpty()) {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        SectionTitle("做法", "${recipe.steps.size} 步")
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            recipe.steps.forEachIndexed { index, step ->
                                Column(
                                    Modifier.fillMaxWidth().lineCard(skin, 16.dp).padding(14.dp),
                                    verticalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                        Box(Modifier.size(24.dp).background(skin.accent, CircleShape), contentAlignment = Alignment.Center) {
                                            Text("${index + 1}", color = skin.onAccent, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                                        }
                                        Text(step, color = skin.ink, fontSize = 15.sp, lineHeight = 23.sp, modifier = Modifier.weight(1f))
                                    }
                                    val dur = StepDuration.first(step)
                                    if (dur != null) {
                                        Row(Modifier.padding(start = 36.dp)) {
                                            PressBox(onClick = { onOpenTimer(dur.second, dur.first) }, pressedScale = 0.96f) {
                                                Row(
                                                    Modifier.height(28.dp).background(skin.deep, CircleShape).padding(horizontal = 10.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(5.dp)
                                                ) {
                                                    SfIcon("timer", tint = skin.accent, size = 12.dp, strokeWidth = 1.9f)
                                                    Text(dur.second, color = skin.accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // 备注
                if (recipe.notes.isNotBlank()) {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        SectionTitle("备注")
                        Text(
                            recipe.notes, color = skin.ink, fontSize = 14.sp, lineHeight = 24.sp,
                            modifier = Modifier.fillMaxWidth().lineCard(skin, 16.dp).padding(14.dp)
                        )
                    }
                }

                if (recipe.fromName.isNotBlank()) {
                    Text("参考自 ${recipe.fromName}", color = skin.muted, fontSize = 12.sp)
                }
            }
        }
    }

    if (showDelete) {
        DetailChoiceSheet(
            title = "确定删除这道菜谱？",
            message = "删除后菜谱广场和列表里都不再显示。",
            skin = skin,
            options = listOf(Triple("删除", skin.danger, {
                showDelete = false
                working = true
                scope.launch {
                    try { Api.deleteRecipe(recipe.id); onChanged(); onBack() }
                    catch (e: ApiException) { alertText = e.message ?: "删除失败" }
                    catch (e: Exception) { alertText = "删除失败，稍后再试" }
                    working = false
                }
            })),
            onDismiss = { showDelete = false }
        )
    }
    if (showReport) {
        DetailChoiceSheet(
            title = "举报原因",
            message = "举报后管理员会核实处理，恶意举报可能会被限制使用。",
            skin = skin,
            options = listOf("垃圾广告", "色情低俗", "违法违规", "侵权抄袭", "其他").map { reason ->
                Triple(reason, skin.ink, {
                    showReport = false
                    if (!reporting) {
                        reporting = true
                        scope.launch {
                            try { Api.reportRecipe(recipe.id, reason); alertText = "已提交举报，管理员会尽快核实处理。" }
                            catch (e: ApiException) { alertText = e.message ?: "举报失败" }
                            catch (e: Exception) { alertText = "举报失败，稍后再试" }
                            reporting = false
                        }
                    }
                })
            },
            onDismiss = { showReport = false }
        )
    }
    if (showBlock) {
        DetailChoiceSheet(
            title = "拉黑作者？",
            message = "拉黑后，广场和列表里将不再显示这位作者（${recipe.authorName}）的菜谱；可以随时在「设置 → 黑名单」里解除。",
            skin = skin,
            options = listOf(Triple("拉黑并隐藏他的菜谱", skin.danger, {
                showBlock = false
                if (!blocking && recipe.authorId.isNotEmpty()) {
                    blocking = true
                    scope.launch {
                        try { Api.blockUser(recipe.authorId); alertText = "已拉黑该作者，他的菜谱将不再显示。"; onChanged(); onBack() }
                        catch (e: ApiException) { alertText = e.message ?: "操作失败" }
                        catch (e: Exception) { alertText = "操作失败，稍后再试" }
                        blocking = false
                    }
                }
            })),
            onDismiss = { showBlock = false }
        )
    }
    if (alertText.isNotEmpty()) {
        AlertDialog(
            onDismissRequest = { alertText = "" },
            containerColor = skin.card,
            title = { Text("提示", color = skin.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold) },
            text = { Text(alertText, color = skin.ink, fontSize = 14.sp) },
            confirmButton = { TextButton(onClick = { alertText = "" }) { Text("知道了", color = skin.accent, fontWeight = FontWeight.SemiBold) } }
        )
    }
}

@Composable
private fun MetaChip(icon: String, text: String, skin: Skin) {
    Row(
        Modifier.height(28.dp).background(skin.card, CircleShape).border(1.dp, skin.line, CircleShape).padding(horizontal = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        SfIcon(icon, tint = skin.muted, size = 12.dp, strokeWidth = 1.7f)
        Text(text, color = skin.muted, fontSize = 12.sp, maxLines = 1)
    }
}

@Composable
private fun DetailMenuItem(text: String, icon: String, color: Color, skin: Skin, enabled: Boolean = true, onClick: () -> Unit) {
    PressBox(onClick = onClick, enabled = enabled, modifier = Modifier.fillMaxWidth(), pressedScale = 0.98f) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 11.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            SfIcon(icon, tint = if (enabled) color else color.copy(alpha = 0.4f), size = 18.dp, strokeWidth = 1.7f)
            Text(text, color = if (enabled) color else color.copy(alpha = 0.4f), fontSize = 15.sp)
        }
    }
}

@Composable
private fun DetailChoiceSheet(
    title: String,
    message: String,
    skin: Skin,
    options: List<Triple<String, Color, () -> Unit>>,
    onDismiss: () -> Unit
) {
    ZhuSheet(onDismiss = onDismiss) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(title, color = skin.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
            Text(message, color = skin.muted, fontSize = 13.sp, lineHeight = 19.sp, textAlign = TextAlign.Center)
            Column(Modifier.fillMaxWidth().background(skin.card, RoundedCornerShape(16.dp)).border(1.dp, skin.line, RoundedCornerShape(16.dp))) {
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
                Box(Modifier.fillMaxWidth().height(52.dp).background(skin.card, RoundedCornerShape(16.dp)).border(1.dp, skin.line, RoundedCornerShape(16.dp)), contentAlignment = Alignment.Center) {
                    Text("取消", color = skin.ink, fontSize = 16.sp, fontWeight = FontWeight.Medium)
                }
            }
        }
    }
}

@Composable
fun TimerScreen(label: String, seconds: Double, onBack: () -> Unit) {
    val skin = LocalSkin.current
    val total = remember(seconds) { maxOf(1.0, seconds) }
    var remaining by remember(seconds) { mutableStateOf(total) }
    var running by remember(seconds) { mutableStateOf(true) }
    var done by remember(seconds) { mutableStateOf(false) }

    LaunchedEffect(running, remaining <= 0) {
        if (running && remaining > 0) {
            while (running && remaining > 0) {
                delay(200)
                remaining = maxOf(0.0, remaining - 0.2)
                if (remaining <= 0.0) { running = false; done = true }
            }
        }
    }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "计时", backLabel = "菜谱详情", onBack = onBack)
            Column(
                Modifier.fillMaxSize().padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center
            ) {
                Text(
                    if (done) "时间到" else StepDuration.formatClock(remaining),
                    color = if (done) skin.accent else skin.ink,
                    fontSize = 46.sp, fontWeight = FontWeight.Bold
                )
                Text(label.ifBlank { "计时" }, color = skin.muted, fontSize = 14.sp, modifier = Modifier.padding(top = 16.dp))
                Row(Modifier.padding(top = 22.dp), horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally)) {
                    if (running) {
                        TimerBtn("暂停", "pause", false, skin) { running = false }
                    } else {
                        TimerBtn("继续", "play", false, skin, enabled = !done && remaining > 0) { running = true }
                    }
                    TimerBtn("重开", "arrow.counterclockwise", false, skin) {
                        remaining = total; running = true; done = false
                    }
                    if (done) {
                        TimerBtn("好的", "checkmark", true, skin) { onBack() }
                    } else {
                        TimerBtn("关闭", "xmark", false, skin) { onBack() }
                    }
                }
            }
        }
    }
}

@Composable
private fun TimerBtn(title: String, icon: String, primary: Boolean, skin: Skin, enabled: Boolean = true, onClick: () -> Unit) {
    PressBox(onClick = onClick, enabled = enabled, pressedScale = 0.96f) {
        Row(
            Modifier.height(40.dp)
                .background(if (primary) skin.accent else skin.card, RoundedCornerShape(12.dp))
                .border(1.dp, if (primary) Color.Transparent else skin.line, RoundedCornerShape(12.dp))
                .padding(horizontal = 13.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp)
        ) {
            val color = if (primary) Color.White else skin.ink
            SfIcon(icon, tint = if (enabled) color else color.copy(alpha = 0.4f), size = 13.dp, strokeWidth = 2f)
            Text(title, color = if (enabled) color else color.copy(alpha = 0.4f), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}
