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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cloud.aiyz.zhuoji.nativeapp.data.*
import kotlinx.coroutines.launch

private val editorPresetTags = listOf("家常", "快手", "荤菜", "素菜", "汤羹", "主食", "甜品", "凉菜", "早餐", "宴客")

@Composable
fun EditorScreen(draft: RecipeDraft, onBack: () -> Unit, onSaved: () -> Unit) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var title by remember { mutableStateOf(draft.title) }
    var time by remember { mutableStateOf(draft.time) }
    var servings by remember { mutableStateOf(draft.servings) }
    var notes by remember { mutableStateOf(draft.notes) }
    var tags by remember { mutableStateOf(draft.tags.toList()) }
    var customTag by remember { mutableStateOf("") }
    var ingredients by remember { mutableStateOf(draft.ingredients.map { it.copy() }) }
    var steps by remember { mutableStateOf(draft.steps.toList()) }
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
        if (title.trim().isEmpty()) { error = "菜名要填一下"; return }
        if (ingredients.none { it.name.isNotBlank() } && steps.none { it.isNotBlank() }) { error = "至少填一种食材或一步做法"; return }
        error = ""
        saving = true
        scope.launch {
            try {
                val uploaded = mutableListOf<String>()
                newImages.forEachIndexed { idx, bmp ->
                    statusText = "上传照片 ${idx + 1}/${newImages.size}…"
                    uploaded.add(Api.uploadPhoto(bmp))
                }
                val finalDraft = RecipeDraft(
                    existingId = draft.existingId,
                    title = title.trim(),
                    servings = servings.trim(),
                    time = time.trim(),
                    tags = tags.toMutableList(),
                    ingredients = ingredients.filter { it.name.isNotBlank() }.map { Ingredient(it.name.trim(), it.amount.trim()) }.toMutableList(),
                    steps = steps.filter { it.isNotBlank() }.toMutableList(),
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
                saving = false
                onSaved()
                onBack()
                if ((finalDraft.imageIds.isEmpty() && draft.aiCover.isEmpty()) && saved != null) {
                    scope.launch { try { Api.requestAiCover(saved.id) } catch (_: Exception) {} }
                }
                toast("菜谱已保存")
            } catch (e: ApiException) {
                error = e.message ?: "保存失败"; saving = false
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
                    onBack = { if (!saving) onBack() },
                    actions = {
                        PressBox(onClick = { save() }, enabled = !saving, modifier = Modifier.padding(end = 8.dp), pressedScale = 0.95f) {
                            Text(if (saving) "保存中" else "保存", color = skin.accent, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(8.dp))
                        }
                    }
                )
                Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
                    // 照片
                    Column {
                        SectionTitle("照片", "最多 12 张")
                        Row(Modifier.padding(top = 10.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            imageIds.forEachIndexed { idx, id ->
                                Box(Modifier.size(84.dp)) {
                                    CoverView(id, title, size = 84.dp, radius = 14.dp)
                                    SmallDeleteButton(Modifier.align(Alignment.TopEnd)) { imageIds = imageIds.filterIndexed { i, _ -> i != idx } }
                                }
                            }
                            newImages.forEachIndexed { idx, bmp ->
                                Box(Modifier.size(84.dp)) {
                                    Image(bmp.asImageBitmap(), null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(14.dp)))
                                    SmallDeleteButton(Modifier.align(Alignment.TopEnd)) { newImages = newImages.filterIndexed { i, _ -> i != idx } }
                                }
                            }
                            if (imageIds.isEmpty() && newImages.isEmpty() && draft.aiCover.isNotEmpty()) {
                                Box(Modifier.size(84.dp)) {
                                    CoverView(draft.aiCover, title, size = 84.dp, radius = 14.dp)
                                    Text("AI 封面", color = Color.White, fontSize = 9.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.align(Alignment.BottomStart).padding(4.dp).background(Color.Black.copy(alpha = 0.45f), RoundedCornerShape(6.dp)).padding(horizontal = 5.dp, vertical = 2.dp))
                                }
                            }
                            PressBox(onClick = { gallery() }, modifier = Modifier.size(84.dp), pressedScale = 0.95f) {
                                Column(Modifier.fillMaxSize().softCard(skin, 14.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                                    Icon(Icons.Filled.AddPhotoAlternate, null, tint = skin.accent, modifier = Modifier.size(24.dp))
                                    Text("相册", color = skin.muted, fontSize = 11.sp, modifier = Modifier.padding(top = 4.dp))
                                }
                            }
                            PressBox(onClick = { camera() }, modifier = Modifier.size(84.dp), pressedScale = 0.95f) {
                                Column(Modifier.fillMaxSize().softCard(skin, 14.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                                    Icon(Icons.Filled.PhotoCamera, null, tint = skin.accent, modifier = Modifier.size(24.dp))
                                    Text("拍照", color = skin.muted, fontSize = 11.sp, modifier = Modifier.padding(top = 4.dp))
                                }
                            }
                        }
                    }
                    // 基本信息
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        SectionTitle("基本信息")
                        ZField(label = "菜名", value = title, onValueChange = { title = it }, placeholder = "例如：红烧肉")
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            ZField(label = "耗时", value = time, onValueChange = { time = it }, placeholder = "30 分钟", modifier = Modifier.weight(1f))
                            ZField(label = "份量", value = servings, onValueChange = { servings = it }, placeholder = "2 人份", modifier = Modifier.weight(1f))
                        }
                    }
                    // 标签
                    Column {
                        SectionTitle("标签")
                        Row(Modifier.padding(top = 10.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            (editorPresetTags + tags.filter { it !in editorPresetTags }).distinct().forEach { tag ->
                                val on = tags.contains(tag)
                                PressBox(onClick = { tags = if (on) tags - tag else tags + tag }, pressedScale = 0.95f) {
                                    Text(tag, color = if (on) skin.onAccent else skin.ink, fontSize = 12.sp, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal,
                                        modifier = Modifier.background(if (on) skin.accent else skin.card, CircleShape).border(1.dp, if (on) Color.Transparent else skin.line, CircleShape).padding(horizontal = 12.dp, vertical = 7.dp))
                                }
                            }
                        }
                        Row(Modifier.padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            ZField(value = customTag, onValueChange = { customTag = it }, placeholder = "自定义标签", modifier = Modifier.weight(1f), minHeight = 42.dp)
                            PressBox(onClick = {
                                val t = customTag.trim()
                                if (t.isNotEmpty() && !tags.contains(t)) tags = tags + t
                                customTag = ""
                            }, pressedScale = 0.95f) {
                                Text("添加", color = skin.accent, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(horizontal = 10.dp, vertical = 10.dp))
                            }
                        }
                    }
                    // 食材
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        SectionTitle("食材", "${ingredients.count { it.name.isNotBlank() }} 种")
                        ingredients.forEachIndexed { idx, ing ->
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                ZField(value = ing.name, onValueChange = { v -> ingredients = ingredients.toMutableList().also { list -> list[idx] = list[idx].copy(name = v) } }, placeholder = "食材名", modifier = Modifier.weight(1.2f), minHeight = 44.dp)
                                ZField(value = ing.amount, onValueChange = { v -> ingredients = ingredients.toMutableList().also { list -> list[idx] = list[idx].copy(amount = v) } }, placeholder = "用量", modifier = Modifier.weight(0.8f), minHeight = 44.dp)
                                PressBox(onClick = { ingredients = ingredients.filterIndexed { i, _ -> i != idx } }, modifier = Modifier.size(32.dp), pressedScale = 0.9f) {
                                    Icon(Icons.Filled.RemoveCircleOutline, "删除食材", tint = skin.danger, modifier = Modifier.size(21.dp))
                                }
                            }
                        }
                        PressBox(onClick = { ingredients = ingredients + Ingredient() }, pressedScale = 0.97f) {
                            Text("+ 添加食材", color = skin.accent, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(vertical = 6.dp))
                        }
                    }
                    // 步骤
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        SectionTitle("做法", "${steps.count { it.isNotBlank() }} 步")
                        steps.forEachIndexed { idx, step ->
                            Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Box(Modifier.size(26.dp).padding(top = 4.dp).background(skin.accentSoft, CircleShape), contentAlignment = Alignment.Center) { Text("${idx + 1}", color = skin.accent, fontSize = 12.sp, fontWeight = FontWeight.Bold) }
                                ZField(value = step, onValueChange = { v -> steps = steps.toMutableList().also { list -> list[idx] = v } }, placeholder = "这一步怎么做…", modifier = Modifier.weight(1f), singleLine = false, minHeight = 48.dp)
                                PressBox(onClick = { steps = steps.filterIndexed { i, _ -> i != idx } }, modifier = Modifier.size(32.dp).padding(top = 4.dp), pressedScale = 0.9f) {
                                    Icon(Icons.Filled.RemoveCircleOutline, "删除步骤", tint = skin.danger, modifier = Modifier.size(21.dp))
                                }
                            }
                        }
                        PressBox(onClick = { steps = steps + "" }, pressedScale = 0.97f) {
                            Text("+ 添加一步", color = skin.accent, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(vertical = 6.dp))
                        }
                    }
                    // 小贴士
                    Column {
                        SectionTitle("小贴士")
                        ZField(value = notes, onValueChange = { notes = it }, placeholder = "火候、替代食材、注意事项…", modifier = Modifier.padding(top = 10.dp), singleLine = false, minHeight = 90.dp)
                    }
                    if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)
                    Spacer(Modifier.height(30.dp))
                }
            }
        }
        if (saving) {
            Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.18f)), contentAlignment = Alignment.Center) {
                Column(Modifier.background(skin.card, RoundedCornerShape(18.dp)).padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp)
                    Text(statusText.ifEmpty { "保存中…" }, color = skin.ink, fontSize = 14.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(top = 12.dp))
                }
            }
        }
    }
}

@Composable
private fun SmallDeleteButton(modifier: Modifier = Modifier, onClick: () -> Unit) {
    PressBox(onClick = onClick, modifier = modifier.size(22.dp), pressedScale = 0.85f) {
        Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.55f), CircleShape), contentAlignment = Alignment.Center) {
            Icon(Icons.Filled.Close, "删除", tint = Color.White, modifier = Modifier.size(12.dp))
        }
    }
}
