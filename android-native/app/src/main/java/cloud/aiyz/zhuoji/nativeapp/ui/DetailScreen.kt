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
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cloud.aiyz.zhuoji.nativeapp.data.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun DetailScreen(
    recipe: Recipe,
    onBack: () -> Unit,
    onOpenEditor: (RecipeDraft) -> Unit,
    onOpenTimer: (String) -> Unit,
    onOpenShare: (Recipe) -> Unit = {},
    onChanged: () -> Unit
) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    val myId = AuthStore.user?.id ?: ""
    val isMine = recipe.authorId == myId
    var working by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var showDelete by remember { mutableStateOf(false) }
    var showReport by remember { mutableStateOf(false) }
    var showBlock by remember { mutableStateOf(false) }
    var reporting by remember { mutableStateOf(false) }
    var blocking by remember { mutableStateOf(false) }
    var menuOpen by remember { mutableStateOf(false) }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "", onBack = onBack, actions = {
                Box {
                    PressBox(onClick = { menuOpen = true }, modifier = Modifier.size(38.dp), pressedScale = 0.9f) {
                        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Icon(Icons.Filled.MoreVert, "更多操作", tint = skin.ink, modifier = Modifier.size(22.dp)) }
                    }
                    DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }, containerColor = skin.card) {
                        DropdownMenuItem(
                            text = { Text("分享", color = skin.ink, fontSize = 15.sp) },
                            leadingIcon = { Icon(Icons.Filled.Share, null, tint = skin.ink, modifier = Modifier.size(18.dp)) },
                            onClick = { menuOpen = false; onOpenShare(recipe) }
                        )
                        if (isMine) {
                            DropdownMenuItem(
                                text = { Text("编辑菜谱", color = skin.ink, fontSize = 15.sp) },
                                leadingIcon = { Icon(Icons.Filled.Edit, null, tint = skin.ink, modifier = Modifier.size(18.dp)) },
                                onClick = { menuOpen = false; onOpenEditor(recipe.toDraft()) }
                            )
                            DropdownMenuItem(
                                text = { Text("删除菜谱", color = skin.danger, fontSize = 15.sp) },
                                leadingIcon = { Icon(Icons.Filled.Delete, null, tint = skin.danger, modifier = Modifier.size(18.dp)) },
                                onClick = { menuOpen = false; showDelete = true }
                            )
                        } else {
                            DropdownMenuItem(
                                text = { Text(if (working) "正在添加…" else "添加到我的菜谱", color = skin.ink, fontSize = 15.sp) },
                                leadingIcon = { Icon(Icons.Filled.Add, null, tint = skin.ink, modifier = Modifier.size(18.dp)) },
                                enabled = !working,
                                onClick = {
                                    menuOpen = false
                                    if (working) return@DropdownMenuItem
                                    working = true; error = ""
                                    scope.launch {
                                        try {
                                            val copied = Api.copyRecipe(recipe)
                                            if (copied != null) { onChanged(); toast("已添加到我的菜谱") } else error = "添加失败，稍后再试"
                                        } catch (e: ApiException) { error = e.message ?: "添加失败" } catch (e: Exception) { error = "添加失败，稍后再试" }
                                        working = false
                                    }
                                }
                            )
                            DropdownMenuItem(
                                text = { Text("举报", color = skin.ink, fontSize = 15.sp) },
                                leadingIcon = { Icon(Icons.Filled.Warning, null, tint = skin.ink, modifier = Modifier.size(18.dp)) },
                                onClick = { menuOpen = false; showReport = true }
                            )
                            if (recipe.authorId.isNotEmpty()) {
                                DropdownMenuItem(
                                    text = { Text("拉黑作者", color = skin.danger, fontSize = 15.sp) },
                                    leadingIcon = { Icon(Icons.Filled.Lock, null, tint = skin.danger, modifier = Modifier.size(18.dp)) },
                                    onClick = { menuOpen = false; showBlock = true }
                                )
                            }
                        }
                    }
                }
            })
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
                Box(Modifier.fillMaxWidth().height(230.dp).clip(RoundedCornerShape(22.dp)).background(skin.deep), contentAlignment = Alignment.Center) {
                    val cover = recipe.coverId
                    if (cover != null) {
                        CoverView(cover, recipe.title, size = 230.dp, radius = 22.dp, skin = skin)
                    } else {
                        Text(recipe.title.take(1), color = skin.ink.copy(alpha = 0.4f), fontSize = 80.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
                    }
                }
                Spacer(Modifier.height(16.dp))
                Text(recipe.title, color = skin.ink, fontSize = 27.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif, lineHeight = 35.sp)
                Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    if (recipe.time.isNotBlank()) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Filled.Schedule, null, tint = skin.accent, modifier = Modifier.size(14.dp))
                            Text(recipe.time.timeText(), color = skin.accent, fontSize = 13.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(start = 4.dp))
                        }
                    }
                    if (recipe.servings.isNotBlank()) Text(recipe.servings, color = skin.muted, fontSize = 13.sp)
                    val author = if (isMine) (AuthStore.user?.displayName ?: recipe.authorName) else recipe.authorName
                    if (author.isNotBlank()) Text(author, color = skin.muted, fontSize = 13.sp)
                }
                if (recipe.tags.isNotEmpty()) {
                    Row(Modifier.padding(top = 12.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        recipe.tags.forEach { tag ->
                            Text(tag, color = skin.ink, fontSize = 12.sp, modifier = Modifier.background(skin.card, CircleShape).border(1.dp, skin.line, CircleShape).padding(horizontal = 11.dp, vertical = 6.dp))
                        }
                    }
                }
                if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp, modifier = Modifier.padding(top = 12.dp))
                if (recipe.ingredients.isNotEmpty()) {
                    Spacer(Modifier.height(20.dp))
                    SectionTitle("食材", "${recipe.ingredients.size} 种")
                    Column(Modifier.fillMaxWidth().padding(top = 10.dp).softCard(skin).padding(horizontal = 14.dp)) {
                        recipe.ingredients.forEachIndexed { idx, ing ->
                            Row(Modifier.fillMaxWidth().height(46.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(ing.name, color = skin.ink, fontSize = 15.sp, modifier = Modifier.weight(1f))
                                Text(ing.amount, color = skin.muted, fontSize = 14.sp)
                            }
                            if (idx < recipe.ingredients.size - 1) HorizontalDivider(color = skin.line, thickness = 1.dp)
                        }
                    }
                }
                if (recipe.steps.isNotEmpty()) {
                    Spacer(Modifier.height(20.dp))
                    SectionTitle("做法", "${recipe.steps.size} 步")
                    Column(Modifier.padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        recipe.steps.forEachIndexed { idx, step ->
                            Row(Modifier.fillMaxWidth().softCard(skin).padding(14.dp), verticalAlignment = Alignment.Top) {
                                Box(Modifier.size(26.dp).background(skin.accentSoft, CircleShape), contentAlignment = Alignment.Center) {
                                    Text("${idx + 1}", color = skin.accent, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                                }
                                Text(step, color = skin.ink, fontSize = 15.sp, lineHeight = 23.sp, modifier = Modifier.weight(1f).padding(start = 10.dp))
                            }
                        }
                    }
                }
                if (recipe.notes.isNotBlank()) {
                    Spacer(Modifier.height(20.dp))
                    SectionTitle("小贴士")
                    Text(recipe.notes, color = skin.muted, fontSize = 14.sp, lineHeight = 22.sp, modifier = Modifier.fillMaxWidth().padding(top = 10.dp).softCard(skin).padding(14.dp))
                }
                Spacer(Modifier.height(20.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    GhostButton("计时器", onClick = { onOpenTimer(recipe.title) }, modifier = Modifier.weight(1f))
                    if (isMine) {
                        PrimaryButton("编辑菜谱", onClick = { onOpenEditor(recipe.toDraft()) }, modifier = Modifier.weight(1f))
                    }
                }
                Spacer(Modifier.height(30.dp))
            }
        }
    }

    if (showDelete) {
        AlertDialog(
            onDismissRequest = { showDelete = false }, containerColor = skin.card,
            title = { Text("确定删除这道菜谱？", color = skin.ink, fontWeight = FontWeight.Bold) },
            text = { Text("删除后菜谱广场和列表里都不再显示。", color = skin.muted) },
            confirmButton = { TextButton(onClick = {
                showDelete = false
                working = true
                scope.launch {
                    try { Api.deleteRecipe(recipe.id); onChanged(); onBack() }
                    catch (e: ApiException) { error = e.message ?: "删除失败"; onBack() }
                    catch (e: Exception) { error = "删除失败"; onBack() }
                }
            }) { Text("删除", color = skin.danger, fontWeight = FontWeight.SemiBold) } },
            dismissButton = { TextButton(onClick = { showDelete = false }) { Text("取消", color = skin.muted) } }
        )
    }
    if (showReport) {
        AlertDialog(
            onDismissRequest = { showReport = false }, containerColor = skin.card,
            title = { Text("举报原因", color = skin.ink, fontWeight = FontWeight.Bold) },
            text = {
                Column {
                    listOf("垃圾广告", "色情低俗", "违法违规", "侵权抄袭", "其他").forEach { reason ->
                        PressBox(onClick = {
                            showReport = false
                            if (reporting) return@PressBox
                            reporting = true
                            scope.launch {
                                try { Api.reportRecipe(recipe.id, reason); toast("已提交举报，管理员会尽快核实处理") }
                                catch (e: ApiException) { toast(e.message ?: "举报失败") }
                                catch (e: Exception) { toast("举报失败，稍后再试") }
                                reporting = false
                            }
                        }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.98f) {
                            Text(reason, color = skin.ink, fontSize = 15.sp, modifier = Modifier.fillMaxWidth().padding(vertical = 11.dp))
                        }
                    }
                    Text("举报后管理员会核实处理，恶意举报可能会被限制使用。", color = skin.muted, fontSize = 12.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 6.dp))
                }
            },
            confirmButton = { TextButton(onClick = { showReport = false }) { Text("取消", color = skin.muted) } }
        )
    }
    if (showBlock) {
        AlertDialog(
            onDismissRequest = { showBlock = false }, containerColor = skin.card,
            title = { Text("拉黑作者？", color = skin.ink, fontWeight = FontWeight.Bold) },
            text = { Text("拉黑后，列表和广场里将不再显示「${recipe.authorName}」的菜谱；可以随时在「设置 → 黑名单」解除。", color = skin.muted, fontSize = 13.sp, lineHeight = 19.sp) },
            confirmButton = { TextButton(onClick = {
                showBlock = false
                if (blocking || recipe.authorId.isEmpty()) return@TextButton
                blocking = true
                scope.launch {
                    try {
                        Api.blockUser(recipe.authorId)
                        toast("已拉黑该作者")
                        onChanged(); onBack()
                    } catch (e: ApiException) { toast(e.message ?: "操作失败") }
                    catch (e: Exception) { toast("操作失败，稍后再试") }
                    blocking = false
                }
            }) { Text("拉黑并隐藏", color = skin.danger, fontWeight = FontWeight.SemiBold) } },
            dismissButton = { TextButton(onClick = { showBlock = false }) { Text("取消", color = skin.muted) } }
        )
    }
}

@Composable
fun TimerScreen(label: String, onBack: () -> Unit) {
    val skin = LocalSkin.current
    var total by remember { mutableStateOf(180) }
    var remaining by remember { mutableStateOf(180) }
    var running by remember { mutableStateOf(false) }
    var done by remember { mutableStateOf(false) }
    var started by remember { mutableStateOf(false) }

    LaunchedEffect(running) {
        while (running && remaining > 0) {
            delay(1000)
            remaining -= 1
            if (remaining <= 0) { running = false; done = true }
        }
    }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "计时", onBack = onBack)
            Column(Modifier.fillMaxSize().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                val mins = remaining / 60
                val secs = remaining % 60
                Text(if (done) "时间到" else String.format("%02d:%02d", mins, secs), color = if (done) skin.accent else skin.ink, fontSize = 58.sp, fontWeight = FontWeight.Bold)
                Text(label.ifBlank { "计时" }, color = skin.muted, fontSize = 14.sp, modifier = Modifier.padding(top = 8.dp))
                if (!started) {
                    Text("选择时长", color = skin.muted, fontSize = 13.sp, modifier = Modifier.padding(top = 24.dp))
                    Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(1, 3, 5, 10, 15, 30).forEach { m ->
                            PressBox(onClick = { total = m * 60; remaining = total; done = false; started = false }, pressedScale = 0.95f) {
                                Text("${m}分", color = if (total == m * 60) skin.onAccent else skin.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.background(if (total == m * 60) skin.accent else skin.card, CircleShape).border(1.dp, if (total == m * 60) Color.Transparent else skin.line, CircleShape).padding(horizontal = 14.dp, vertical = 9.dp))
                            }
                        }
                    }
                }
                Row(Modifier.padding(top = 26.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (!done) {
                        Button(
                            onClick = { started = true; running = !running },
                            colors = ButtonDefaults.buttonColors(containerColor = skin.accent),
                            shape = RoundedCornerShape(14.dp)
                        ) { Text(if (running) "暂停" else "开始", color = skin.onAccent, fontWeight = FontWeight.SemiBold) }
                        OutlinedButton(onClick = { running = false; remaining = total; done = false; started = false }, shape = RoundedCornerShape(14.dp)) {
                            Text("重开", color = skin.ink)
                        }
                        OutlinedButton(onClick = onBack, shape = RoundedCornerShape(14.dp)) { Text("关闭", color = skin.ink) }
                    } else {
                        Button(onClick = onBack, colors = ButtonDefaults.buttonColors(containerColor = skin.accent), shape = RoundedCornerShape(14.dp)) { Text("好的", color = skin.onAccent, fontWeight = FontWeight.SemiBold) }
                    }
                }
            }
        }
    }
}
