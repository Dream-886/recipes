package cloud.aiyz.zhuoji.nativeapp.ui

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cloud.aiyz.zhuoji.nativeapp.data.*
import kotlinx.coroutines.launch

@Composable
fun EditorScreen(draft: RecipeDraft, onBack: () -> Unit, onSaved: () -> Unit) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var title by remember { mutableStateOf(draft.title) }
    var time by remember { mutableStateOf(draft.time) }
    var servings by remember { mutableStateOf(draft.servings) }
    var notes by remember { mutableStateOf(draft.notes) }
    var tags by remember { mutableStateOf(RecipeCategory.normalize(draft.tags, draft.title, draft.ingredients, draft.steps)) }
    var ingredients by remember { mutableStateOf(IngredientGroup.normalize(draft.ingredients.map { it.copy() }.ifEmpty { mutableListOf(Ingredient()) }).toMutableList()) }
    var collapsedGroups by remember { mutableStateOf(setOf<String>()) }
    var menuOpenIdx by remember { mutableStateOf<Int?>(null) }
    var steps by remember { mutableStateOf(draft.steps.toList().ifEmpty { listOf("") }) }
    var imageIds by remember { mutableStateOf(draft.imageIds.toList()) }
    var newImages by remember { mutableStateOf(draft.newImages.toList()) }
    var saving by remember { mutableStateOf(false) }
    var statusText by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }

    val gallery = rememberGalleryPicker(multi = true, maxCount = 12) { bmps ->
        val remain = 12 - imageIds.size - newImages.size
        if (remain > 0) newImages = newImages + bmps.take(remain)
    }
    val camera = rememberCameraPicker { bmp ->
        if (12 - imageIds.size - newImages.size > 0) newImages = newImages + bmp
    }

    fun save() {
        if (saving) return
        error = ""
        saving = true
        statusText = "保存中…"
        scope.launch {
            try {
                val uploaded = mutableListOf<String>()
                newImages.forEachIndexed { idx, bmp ->
                    statusText = "正在上传照片 ${idx + 1}/${newImages.size}…"
                    uploaded.add(Api.uploadPhoto(bmp))
                }
                val finalTitle = title.trim().ifEmpty { "未命名菜谱" }
                val finalDraft = RecipeDraft(
                    existingId = draft.existingId,
                    title = finalTitle,
                    servings = servings.trim(),
                    time = time.trim(),
                    tags = tags.map { it.trim() }.filter { it.isNotEmpty() }.distinct().toMutableList(),
                    ingredients = IngredientGroup.normalize(ingredients).map { Ingredient(it.name.trim(), it.amount.trim(), it.group) }.filter { it.name.isNotEmpty() }.toMutableList(),
                    steps = steps.map { it.trim() }.filter { it.isNotEmpty() }.toMutableList(),
                    notes = notes,
                    imageIds = (imageIds + uploaded).toMutableList(),
                    aiCover = draft.aiCover,
                    createdAt = draft.createdAt ?: nowMillis(),
                    authorId = draft.authorId.ifEmpty { AuthStore.user?.id ?: "" },
                    authorName = draft.authorName.ifEmpty { AuthStore.user?.displayName ?: "" },
                    fromId = draft.fromId,
                    fromName = draft.fromName
                )
                statusText = "保存中…"
                val saved = Api.saveRecipe(finalDraft, finalDraft.createdAt)
                val needsAiCover = finalDraft.imageIds.isEmpty() && draft.aiCover.isEmpty()
                saving = false
                onSaved()
                onBack()
                if (needsAiCover && saved != null) {
                    scope.launch { try { Api.requestAiCover(saved.id) } catch (_: Exception) {} }
                }
            } catch (e: ApiException) {
                error = e.message ?: "保存失败，稍后再试"; saving = false
            } catch (e: Exception) {
                error = "保存失败，稍后再试"; saving = false
            }
        }
    }

    Box(Modifier.fillMaxSize()) {
        SkinBackground {
            Column(Modifier.fillMaxSize()) {
                ScreenHeader(
                    title = if (draft.existingId.isEmpty()) "新建菜谱" else "编辑菜谱",
                    backLabel = if (draft.existingId.isEmpty()) "返回" else "菜谱详情",
                    onBack = { if (!saving) onBack() },
                    actions = {
                        PressBox(onClick = { save() }, enabled = !saving, pressedScale = 0.94f) {
                            Text(if (saving) "保存中" else "保存", color = skin.accent, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(horizontal = 6.dp, vertical = 8.dp))
                        }
                    }
                )
                Column(
                    Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp).padding(bottom = 24.dp),
                    verticalArrangement = Arrangement.spacedBy(20.dp)
                ) {
                    // 照片
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        SectionTitle("照片", "最多 12 张")
                        Row(
                            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(vertical = 2.dp),
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            if (imageIds.isEmpty() && newImages.isEmpty() && draft.aiCover.isNotEmpty()) {
                                Box(Modifier.size(84.dp)) {
                                    CoverView(draft.aiCover, title, size = 84.dp, radius = 14.dp)
                                    Box(
                                        Modifier.align(Alignment.BottomStart).padding(5.dp).height(18.dp)
                                            .background(Color.Black.copy(alpha = 0.55f), CircleShape).padding(horizontal = 5.dp),
                                        contentAlignment = Alignment.Center
                                    ) { Text("AI 封面", color = Color.White, fontSize = 9.sp, fontWeight = FontWeight.SemiBold) }
                                }
                            }
                            imageIds.forEachIndexed { idx, id ->
                                Box(Modifier.size(84.dp)) {
                                    CoverView(id, title, size = 84.dp, radius = 14.dp)
                                    Box(Modifier.align(Alignment.TopEnd).offset(x = 4.dp, y = (-4).dp)) {
                                        RemovePhotoBadge(skin) { imageIds = imageIds.filterIndexed { i, _ -> i != idx } }
                                    }
                                }
                            }
                            newImages.forEachIndexed { idx, bmp ->
                                Box(Modifier.size(84.dp)) {
                                    Image(bmp.asImageBitmap(), null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(14.dp)))
                                    Box(Modifier.align(Alignment.TopEnd).offset(x = 4.dp, y = (-4).dp)) {
                                        RemovePhotoBadge(skin) { newImages = newImages.filterIndexed { i, _ -> i != idx } }
                                    }
                                }
                            }
                            if (imageIds.size + newImages.size < 12) {
                                PhotoAddTile("photo.on.rectangle", "相册", skin) { gallery() }
                                PhotoAddTile("camera", "拍照", skin) { camera() }
                            }
                        }
                    }

                    // 基本信息
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        SectionTitle("基本信息")
                        EditorInput(
                            value = title, onValueChange = { title = it }, placeholder = "菜名",
                            fontSize = 17, fontWeight = FontWeight.SemiBold, minHeight = 44.dp
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            EditorInput(value = time, onValueChange = { time = it }, placeholder = "耗时，如 30 分钟", modifier = Modifier.weight(1f))
                            EditorInput(value = servings, onValueChange = { servings = it }, placeholder = "份量，如 2 人份", modifier = Modifier.weight(1f))
                        }
                    }

                    // 标签（只能是统一分类）
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        SectionTitle("分类标签")
                        Row(
                            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            RecipeCategory.all.forEach { tag ->
                                val on = tags.contains(tag)
                                PressBox(onClick = { tags = listOf(tag) }, pressedScale = 0.96f) {
                                    Box(
                                        Modifier.height(32.dp).background(if (on) skin.accent else skin.card, CircleShape)
                                            .border(1.dp, if (on) Color.Transparent else skin.line, CircleShape)
                                            .padding(horizontal = 12.dp),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(tag, color = if (on) Color.White else skin.ink, fontSize = 13.sp, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal)
                                    }
                                }
                            }
                        }
                    }

                    // 食材（折叠分组卡片：原料 / 辅料 / 调料）
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        SectionTitle("食材", "${ingredients.count { it.name.isNotBlank() }} 种")
                        IngredientGroup.all.forEach { group ->
                            val idxs = ingredients.indices.filter { IngredientGroup.effectiveGroup(ingredients[it]) == group }
                            val collapsed = collapsedGroups.contains(group)
                            val validCount = idxs.count { ingredients[it].name.isNotBlank() }
                            Column(Modifier.fillMaxWidth().lineCard(skin, 16.dp)) {
                                Row(
                                    Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 7.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    PressBox(onClick = {
                                        collapsedGroups = if (collapsed) collapsedGroups - group else collapsedGroups + group
                                    }, modifier = Modifier.weight(1f), pressedScale = 0.97f) {
                                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                                            SfIcon("chevron.down", tint = skin.muted, size = 12.dp, strokeWidth = 2f, modifier = Modifier.rotate(if (collapsed) -90f else 0f))
                                            Text(group, color = skin.accent, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                                            Text("${validCount} 种", color = skin.muted, fontSize = 11.sp)
                                        }
                                    }
                                    PressBox(onClick = {
                                        collapsedGroups = collapsedGroups - group
                                        ingredients = (ingredients + Ingredient(group = group)).toMutableList()
                                    }, modifier = Modifier.size(26.dp), pressedScale = 0.9f) {
                                        Box(Modifier.fillMaxSize().background(skin.deep, CircleShape), contentAlignment = Alignment.Center) {
                                            Text("+", color = skin.accent, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                                        }
                                    }
                                }
                                if (!collapsed) {
                                    HorizontalDivider(color = skin.line, thickness = 1.dp)
                                    if (idxs.isEmpty()) {
                                        Text("这一组还没有食材", color = skin.muted, fontSize = 12.sp, modifier = Modifier.fillMaxWidth().padding(vertical = 16.dp), textAlign = TextAlign.Center)
                                    } else {
                                        Column(Modifier.padding(vertical = 6.dp)) {
                                            idxs.forEachIndexed { pos, idx ->
                                                val ing = ingredients.getOrNull(idx) ?: return@forEachIndexed
                                                Row(
                                                    Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 4.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                                ) {
                                                    EditorInput(
                                                        value = ing.name,
                                                        onValueChange = { v -> ingredients = ingredients.toMutableList().also { it[idx] = it[idx].copy(name = v) } },
                                                        placeholder = "食材", modifier = Modifier.weight(1f)
                                                    )
                                                    EditorInput(
                                                        value = ing.amount,
                                                        onValueChange = { v -> ingredients = ingredients.toMutableList().also { it[idx] = it[idx].copy(amount = v) } },
                                                        placeholder = "用量", modifier = Modifier.width(68.dp)
                                                    )
                                                    Box {
                                                        PressBox(onClick = { menuOpenIdx = if (menuOpenIdx == idx) null else idx }, modifier = Modifier.size(28.dp), pressedScale = 0.9f) {
                                                            Box(Modifier.fillMaxSize().background(skin.deep, CircleShape), contentAlignment = Alignment.Center) {
                                                                Text("···", color = skin.accent, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                                                            }
                                                        }
                                                        DropdownMenu(expanded = menuOpenIdx == idx, onDismissRequest = { menuOpenIdx = null }) {
                                                            IngredientGroup.all.forEach { target ->
                                                                DropdownMenuItem(
                                                                    text = { Text(if (target == IngredientGroup.effectiveGroup(ing)) "当前：$target" else "移到 $target", color = skin.ink, fontSize = 13.sp) },
                                                                    onClick = {
                                                                        ingredients = ingredients.toMutableList().also { it[idx] = it[idx].copy(group = target) }
                                                                        collapsedGroups = collapsedGroups - target
                                                                        menuOpenIdx = null
                                                                    }
                                                                )
                                                            }
                                                        }
                                                    }
                                                    if (ingredients.size > 1) {
                                                        PressBox(onClick = { ingredients = ingredients.filterIndexed { i, _ -> i != idx }.toMutableList() }, modifier = Modifier.size(28.dp), pressedScale = 0.9f) {
                                                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                                                SfIcon("minus.circle", tint = skin.muted, size = 20.dp, strokeWidth = 1.7f)
                                                            }
                                                        }
                                                    }
                                                }
                                                if (pos < idxs.size - 1) {
                                                    HorizontalDivider(color = skin.line, thickness = 1.dp, modifier = Modifier.padding(horizontal = 10.dp))
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // 做法
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        SectionTitle("做法", "${steps.count { it.isNotBlank() }} 步")
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            steps.forEachIndexed { idx, step ->
                                Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    Box(Modifier.padding(top = 10.dp).size(24.dp).background(skin.accent, CircleShape), contentAlignment = Alignment.Center) {
                                        Text("${idx + 1}", color = skin.onAccent, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                                    }
                                    EditorInput(
                                        value = step,
                                        onValueChange = { v -> steps = steps.toMutableList().also { it[idx] = v } },
                                        placeholder = if (idx == 0) "第一步做什么" else "接着做什么",
                                        modifier = Modifier.weight(1f), singleLine = false, minHeight = 44.dp
                                    )
                                    if (steps.size > 1) {
                                        PressBox(onClick = { steps = steps.filterIndexed { i, _ -> i != idx } }, modifier = Modifier.padding(top = 8.dp).size(28.dp), pressedScale = 0.9f) {
                                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                                SfIcon("minus.circle", tint = skin.muted, size = 20.dp, strokeWidth = 1.7f)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        AddRowButton("添加步骤", skin) { steps = steps + "" }
                    }

                    // 备注
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        SectionTitle("备注")
                        BasicTextField(
                            value = notes,
                            onValueChange = { notes = it },
                            textStyle = TextStyle(color = skin.ink, fontSize = 15.sp, lineHeight = 22.sp),
                            cursorBrush = SolidColor(skin.accent),
                            modifier = Modifier.fillMaxWidth().heightIn(min = 110.dp)
                                .background(skin.card, RoundedCornerShape(14.dp))
                                .border(1.dp, skin.line, RoundedCornerShape(14.dp))
                                .padding(10.dp)
                        )
                    }

                    if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)
                }
            }
        }
        if (saving) {
            Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.18f)), contentAlignment = Alignment.Center) {
                Column(
                    Modifier.background(skin.card, RoundedCornerShape(18.dp)).padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp, modifier = Modifier.size(26.dp))
                    Text(statusText.ifEmpty { "保存中…" }, color = skin.ink, fontSize = 14.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(top = 12.dp))
                }
            }
        }
    }
}

@Composable
private fun RemovePhotoBadge(skin: Skin, onClick: () -> Unit) {
    PressBox(onClick = onClick, modifier = Modifier.size(20.dp), pressedScale = 0.88f) {
        Box(Modifier.fillMaxSize().background(skin.ink.copy(alpha = 0.7f), CircleShape), contentAlignment = Alignment.Center) {
            SfIcon("xmark", tint = Color.White, size = 10.dp, strokeWidth = 2.4f)
        }
    }
}

@Composable
private fun PhotoAddTile(icon: String, text: String, skin: Skin, onClick: () -> Unit) {
    PressBox(onClick = onClick, modifier = Modifier.size(84.dp), pressedScale = 0.96f) {
        Column(
            Modifier.fillMaxSize().dashedCard(skin, 14.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterVertically)
        ) {
            SfIcon(icon, tint = skin.accent, size = 21.dp, strokeWidth = 1.7f)
            Text(text, color = skin.muted, fontSize = 11.sp, fontWeight = FontWeight.Medium)
        }
    }
}

@Composable
private fun AddRowButton(title: String, skin: Skin, onClick: () -> Unit) {
    PressBox(onClick = onClick, modifier = Modifier.fillMaxWidth(), pressedScale = 0.985f) {
        Row(
            Modifier.fillMaxWidth().height(42.dp).dashedCard(skin, 12.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.CenterVertically
        ) {
            SfIcon("plus.circle", tint = skin.accent, size = 16.dp, strokeWidth = 1.7f)
            Text(title, color = skin.accent, fontSize = 14.sp, fontWeight = FontWeight.Medium)
        }
    }
}

@Composable
private fun EditorInput(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    singleLine: Boolean = true,
    minHeight: Dp = 44.dp,
    fontSize: Int = 15,
    fontWeight: FontWeight = FontWeight.Normal,
    keyboardType: KeyboardType = KeyboardType.Text
) {
    val skin = LocalSkin.current
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        singleLine = singleLine,
        textStyle = TextStyle(color = skin.ink, fontSize = fontSize.sp, fontWeight = fontWeight, lineHeight = (fontSize + 7).sp),
        cursorBrush = SolidColor(skin.accent),
        keyboardOptions = KeyboardOptions(keyboardType = keyboardType),
        modifier = modifier,
        decorationBox = { inner ->
            Box(
                Modifier.fillMaxWidth().heightIn(min = minHeight)
                    .background(skin.card, RoundedCornerShape(12.dp))
                    .border(1.dp, skin.line, RoundedCornerShape(12.dp))
                    .padding(horizontal = 12.dp, vertical = if (singleLine) 0.dp else 11.dp),
                contentAlignment = if (singleLine) Alignment.CenterStart else Alignment.TopStart
            ) {
                if (value.isEmpty() && placeholder.isNotEmpty()) {
                    Text(placeholder, color = skin.muted.copy(alpha = 0.8f), fontSize = fontSize.sp)
                }
                inner()
            }
        }
    )
}