package cloud.aiyz.zhuoji.nativeapp.ui

import android.graphics.Bitmap
import android.util.Base64
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.*
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cloud.aiyz.zhuoji.nativeapp.data.*
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private enum class ScanPhase { ENTRY, RUNNING, ERROR }
private enum class ScanMode { PHOTO, LINK, FORMULA }
private enum class ScanPanel { NONE, LINK, FORMULA, PASTE }

@Composable
fun ScanScreen(onBack: () -> Unit, onFinish: (RecipeDraft) -> Unit) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var phase by remember { mutableStateOf(ScanPhase.ENTRY) }
    var panel by remember { mutableStateOf(ScanPanel.NONE) }
    var mode by remember { mutableStateOf(ScanMode.PHOTO) }
    var failMode by remember { mutableStateOf(ScanMode.PHOTO) }
    var errorText by remember { mutableStateOf("") }
    var photos by remember { mutableStateOf<List<Bitmap>>(emptyList()) }
    var runDone by remember { mutableStateOf(0) }
    var runTotal by remember { mutableStateOf(0) }
    var runStarted by remember { mutableStateOf(0L) }
    var elapsed by remember { mutableStateOf(0) }
    var linkText by remember { mutableStateOf("") }
    var linkError by remember { mutableStateOf("") }
    var pasteText by remember { mutableStateOf("") }
    var pasteError by remember { mutableStateOf("") }
    var formulaPhotos by remember { mutableStateOf<List<Bitmap>>(emptyList()) }
    var formulaVersion by remember { mutableStateOf("home") }
    var formulaError by remember { mutableStateOf("") }
    var job by remember { mutableStateOf<Job?>(null) }

    LaunchedEffect(phase, runStarted) {
        if (phase == ScanPhase.RUNNING) {
            while (true) {
                elapsed = ((System.currentTimeMillis() - runStarted) / 1000L).toInt().coerceAtLeast(0)
                delay(500)
            }
        }
    }

    fun failMessage(e: Throwable): String {
        if (e is ApiException) {
            if (e.code == "expired" || e.status == 402) return "AI 识别到期啦，续上之后就能继续用"
            if (e.code == "timeout" || e.status == 504) return "AI 想太久了，再试一次"
            return e.message ?: "识别失败，稍后再试"
        }
        return "识别失败，稍后再试"
    }

    fun finishSuccess(draft: RecipeDraft) {
        job = null
        onFinish(draft)
    }

    fun handleFailure(e: Throwable, m: ScanMode) {
        if (e is kotlinx.coroutines.CancellationException) return
        job = null
        failMode = m
        errorText = failMessage(e)
        phase = ScanPhase.ERROR
    }

    fun startPhotoScan(images: List<Bitmap>) {
        if (images.isEmpty()) return
        job?.cancel()
        errorText = ""
        panel = ScanPanel.NONE
        phase = ScanPhase.RUNNING
        mode = ScanMode.PHOTO; failMode = ScanMode.PHOTO
        runStarted = System.currentTimeMillis()
        photos = images; runTotal = images.size; runDone = 0
        job = scope.launch {
            try {
                val pages = mutableListOf<AiRecipe>()
                for ((index, bmp) in images.withIndex()) {
                    val bytes = compressBitmap(bmp, 1600, 78) ?: throw ApiException(0, "照片压缩失败，换一张试试", "image")
                    val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                    val res = Api.aiScan(b64)
                    if (res == null || (res.name.isBlank() && res.ingredients.isEmpty() && res.steps.isEmpty())) {
                        throw ApiException(0, "这张图里没认出菜谱内容，换一张清楚一点的试试", "empty")
                    }
                    pages.add(res)
                    runDone = index + 1
                }
                val draft = draftFromAi(pages.mergeAi()).let { it.newImages = images.toMutableList(); it }
                finishSuccess(draft)
            } catch (e: Throwable) { handleFailure(e, ScanMode.PHOTO) }
        }
    }

    fun startLink() {
        val raw = linkText.trim()
        if (raw.isEmpty()) { linkError = "先把分享链接或文案贴进来"; return }
        job?.cancel()
        errorText = ""; linkError = ""
        panel = ScanPanel.NONE
        phase = ScanPhase.RUNNING; mode = ScanMode.LINK; failMode = ScanMode.LINK
        runStarted = System.currentTimeMillis(); runDone = 0; runTotal = 0
        job = scope.launch {
            try {
                val (recipe, author) = Api.aiImport(raw)
                if (recipe == null || (recipe.name.isBlank() && recipe.ingredients.isEmpty() && recipe.steps.isEmpty())) {
                    throw ApiException(0, "这篇图文里没认出菜谱内容，换一篇试试", "empty")
                }
                val sourceLine = if (author.isBlank()) "来源：抖音图文" else "来源：抖音 @$author"
                val notes = listOf(recipe.desc, sourceLine).filter { it.isNotBlank() }.joinToString("\n")
                finishSuccess(draftFromAi(recipe, notes))
            } catch (e: Throwable) { handleFailure(e, ScanMode.LINK) }
        }
    }

    fun startFormula() {
        if (formulaPhotos.isEmpty()) { formulaError = "先拍或选一张配料表照片"; return }
        val images = formulaPhotos
        job?.cancel()
        errorText = ""; formulaError = ""
        panel = ScanPanel.NONE
        phase = ScanPhase.RUNNING; mode = ScanMode.FORMULA; failMode = ScanMode.FORMULA
        runStarted = System.currentTimeMillis(); runDone = 0; runTotal = images.size
        job = scope.launch {
            try {
                val b64s = images.map { bmp ->
                    val bytes = compressBitmap(bmp, 1600, 78) ?: throw ApiException(0, "照片压缩失败，换一张试试", "image")
                    Base64.encodeToString(bytes, Base64.NO_WRAP)
                }
                val res = Api.aiFormula(b64s, formulaVersion)
                val recipe = parseAiRecipe(res.optJSONObject("recipe"))
                if (recipe == null || (recipe.name.isBlank() && recipe.ingredients.isEmpty() && recipe.steps.isEmpty())) {
                    throw ApiException(0, "这份标签没反推出可用配方，换一张清楚点的照片试试", "empty")
                }
                val notes = buildString {
                    if (recipe.desc.isNotBlank()) appendLine(recipe.desc)
                    if (res.s("versionLabel").isNotBlank()) appendLine("版本：${res.s("versionLabel")}")
                    res.optJSONObject("formula")?.let { f ->
                        if (f.s("confidence").isNotBlank()) appendLine("把握：${f.s("confidence")}")
                        val adds = f.arr("additivePlan").objs()
                        if (adds.isNotEmpty()) {
                            appendLine("食品添加剂：")
                            adds.forEach { a ->
                                appendLine("· ${a.s("name")}（${a.s("role")}）" + if (a.s("homeAlternative").isNotBlank()) " → 家庭替代：${a.s("homeAlternative")}" else "")
                            }
                        }
                        f.optJSONObject("nutritionCheck")?.let { n ->
                            if (n.s("note").isNotBlank()) appendLine("营养核对：${n.s("note")}")
                        }
                        (0 until f.arr("caveats").length()).forEach { i -> f.arr("caveats").optString(i).takeIf { it.isNotBlank() }?.let { appendLine("注意：$it") } }
                    }
                    (0 until res.arr("warnings").length()).forEach { i -> res.arr("warnings").optString(i).takeIf { it.isNotBlank() }?.let { appendLine("提示：$it") } }
                }.trim()
                val draft = draftFromAi(recipe, notes).let { it.newImages = images.toMutableList(); it }
                finishSuccess(draft)
            } catch (e: Throwable) { handleFailure(e, ScanMode.FORMULA) }
        }
    }

    fun usePaste() {
        val draft = PasteParser.parse(pasteText)
        val has = draft.title.isNotBlank() && draft.title != "未命名菜谱" || draft.ingredients.any { it.name.isNotBlank() } || draft.steps.any { it.isNotBlank() }
        if (!has) { pasteError = "这段文字里没认出菜谱内容，再检查一下？"; return }
        pasteError = ""
        finishSuccess(draft)
    }

    val gallery = rememberGalleryPicker(multi = true, maxCount = 6) { bmps -> startPhotoScan(bmps) }
    val camera = rememberCameraPicker { bmp -> startPhotoScan(listOf(bmp)) }
    val formulaGallery = rememberGalleryPicker(multi = true, maxCount = 3) { bmps ->
        formulaPhotos = (formulaPhotos + bmps).take(3)
        formulaError = ""
    }
    val formulaCamera = rememberCameraPicker { bmp ->
        if (formulaPhotos.size < 3) formulaPhotos = formulaPhotos + bmp
        formulaError = ""
    }

    fun resetToEntry(target: ScanPanel) {
        job?.cancel(); job = null
        phase = ScanPhase.ENTRY
        panel = target
        errorText = ""
        photos = emptyList(); runDone = 0; runTotal = 0
        if (target != ScanPanel.FORMULA) { formulaPhotos = emptyList(); formulaError = "" }
        if (target != ScanPanel.LINK) { linkText = ""; linkError = "" }
        pasteText = ""; pasteError = ""
    }

    fun cancelRun() {
        job?.cancel(); job = null
        resetToEntry(ScanPanel.NONE)
    }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            // 顶栏：圆形返回/关闭按钮 + 居中标题
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(top = 8.dp, bottom = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                PressBox(onClick = {
                    when (phase) {
                        ScanPhase.ENTRY -> onBack()
                        ScanPhase.RUNNING -> cancelRun()
                        ScanPhase.ERROR -> resetToEntry(ScanPanel.NONE)
                    }
                }, modifier = Modifier.size(38.dp), pressedScale = 0.92f) {
                    Box(
                        Modifier.fillMaxSize().background(skin.card.copy(alpha = 0.9f), CircleShape).border(1.dp, skin.line, CircleShape),
                        contentAlignment = Alignment.Center
                    ) {
                        SfIcon(if (phase == ScanPhase.ENTRY) "chevron.left" else "xmark", tint = skin.ink, size = 16.dp, strokeWidth = 2.2f)
                    }
                }
                Spacer(Modifier.weight(1f))
                Text("识别配方", color = skin.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.weight(1f))
                Spacer(Modifier.size(38.dp))
            }

            AnimatedContent(
                targetState = phase,
                transitionSpec = {
                    (fadeIn(tween(220)) + androidx.compose.animation.slideInVertically(tween(220)) { 8 }) togetherWith fadeOut(tween(160))
                },
                label = "scanPhase"
            ) { ph ->
                when (ph) {
                    ScanPhase.ENTRY -> ScanEntryContent(
                        panel = panel,
                        onPanel = { panel = it },
                        linkText = linkText, onLinkText = { linkText = it }, linkError = linkError,
                        onStartLink = { startLink() },
                        pasteText = pasteText, onPasteText = { pasteText = it }, pasteError = pasteError,
                        onUsePaste = { usePaste() },
                        formulaPhotos = formulaPhotos, onRemoveFormula = { idx -> formulaPhotos = formulaPhotos.filterIndexed { i, _ -> i != idx } },
                        formulaVersion = formulaVersion, onFormulaVersion = { formulaVersion = it },
                        formulaError = formulaError,
                        onFormulaGallery = { formulaGallery() }, onFormulaCamera = { formulaCamera() },
                        onStartFormula = { startFormula() },
                        onGallery = { gallery() }, onCamera = { camera() },
                        onDirectManual = { finishSuccess(RecipeDraft()) }
                    )
                    ScanPhase.RUNNING -> ScanRunningContent(mode, photos, formulaPhotos, runDone, runTotal, elapsed, onCancel = { cancelRun() })
                    ScanPhase.ERROR -> ScanErrorContent(
                        failMode = failMode, errorText = errorText,
                        onRetry = {
                            resetToEntry(if (failMode == ScanMode.LINK) ScanPanel.LINK else if (failMode == ScanMode.FORMULA) ScanPanel.FORMULA else ScanPanel.NONE)
                        },
                        onCamera = { camera() }, onGallery = { gallery() },
                        onCancel = { resetToEntry(ScanPanel.NONE) }
                    )
                }
            }
        }
    }
}

@Composable
private fun ScanEntryContent(
    panel: ScanPanel, onPanel: (ScanPanel) -> Unit,
    linkText: String, onLinkText: (String) -> Unit, linkError: String, onStartLink: () -> Unit,
    pasteText: String, onPasteText: (String) -> Unit, pasteError: String, onUsePaste: () -> Unit,
    formulaPhotos: List<Bitmap>, onRemoveFormula: (Int) -> Unit, formulaVersion: String, onFormulaVersion: (String) -> Unit, formulaError: String,
    onFormulaGallery: () -> Unit, onFormulaCamera: () -> Unit, onStartFormula: () -> Unit,
    onGallery: () -> Unit, onCamera: () -> Unit, onDirectManual: () -> Unit
) {
    val skin = LocalSkin.current
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 28.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // 顶部介绍卡
        Column(
            Modifier.fillMaxWidth().softCard(skin, 24.dp, shadow = true).padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                Modifier.height(28.dp).background(skin.accentSoft, CircleShape).padding(horizontal = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp)
            ) {
                SfIcon("sparkles", tint = skin.accent, size = 13.dp, strokeWidth = 1.7f)
                Text("AI 识别", color = skin.accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            }
            Text("拍张照片或贴个链接，\n我来整理成菜谱", color = skin.ink, fontSize = 25.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif, lineHeight = 33.sp)
        }

        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            EntryShotCard("camera", "拍照识别", skin, Modifier.weight(1f)) { onCamera() }
            EntryShotCard("photo", "从相册选", skin, Modifier.weight(1f)) { onGallery() }
        }

        when (panel) {
            ScanPanel.NONE -> Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                EntryRowCard("square.and.arrow.up", "抖音图文链接", skin) { onPanel(ScanPanel.LINK) }
                EntryRowCard("doc.text", "拍配料表反推料汁", skin) { onPanel(ScanPanel.FORMULA) }
                Row(Modifier.fillMaxWidth().padding(vertical = 2.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(Modifier.weight(1f).height(1.dp).background(skin.line))
                    Text("或", color = skin.muted, fontSize = 12.sp)
                    Box(Modifier.weight(1f).height(1.dp).background(skin.line))
                }
                Column(Modifier.fillMaxWidth().lineCard(skin, 18.dp)) {
                    PressBox(onClick = { onPanel(ScanPanel.PASTE) }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
                        EntryRowLabel("square.and.pencil", "粘贴文字整理", skin, Modifier.padding(horizontal = 14.dp).height(54.dp))
                    }
                    HorizontalDivider(color = skin.line, thickness = 1.dp, modifier = Modifier.padding(start = 46.dp))
                    PressBox(onClick = onDirectManual, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
                        EntryRowLabel("plus", "直接手动录入", skin, Modifier.padding(horizontal = 14.dp).height(54.dp))
                    }
                }
            }

            ScanPanel.LINK -> Column(
                Modifier.fillMaxWidth().background(skin.card.copy(alpha = 0.8f), RoundedCornerShape(22.dp))
                    .border(1.dp, skin.line, RoundedCornerShape(22.dp)).padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                ScanTextArea(
                    value = linkText, onValueChange = onLinkText, minHeight = 120.dp,
                    placeholder = "把抖音分享链接或整段分享文案粘在这里，例如：\n\n7.43 复制打开抖音，看看【xxx】… https://v.douyin.com/xxxx/"
                )
                if (linkError.isNotEmpty()) Text(linkError, color = skin.danger, fontSize = 12.sp)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    ScanGhost("取消", skin, Modifier.weight(1f)) { onPanel(ScanPanel.NONE); }
                    ScanPrimary("解析成菜谱", skin, enabled = linkText.trim().isNotEmpty(), modifier = Modifier.weight(1f)) { onStartLink() }
                }
            }

            ScanPanel.PASTE -> Column(
                Modifier.fillMaxWidth().background(skin.card.copy(alpha = 0.8f), RoundedCornerShape(22.dp))
                    .border(1.dp, skin.line, RoundedCornerShape(22.dp)).padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                ScanTextArea(
                    value = pasteText, onValueChange = onPasteText, minHeight = 150.dp,
                    placeholder = "把配方文字粘在这里，例如：\n\n红烧肉（3人份）\n\n食材\n五花肉 500克\n冰糖 25克\n\n做法\n1. 五花肉切块，冷水下锅焯水。\n2. 小火炒糖色，倒入肉块翻炒上色。"
                )
                if (pasteError.isNotEmpty()) Text(pasteError, color = skin.danger, fontSize = 12.sp)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    ScanGhost("取消", skin, Modifier.weight(1f)) { onPanel(ScanPanel.NONE) }
                    ScanPrimary("整理成菜谱", skin, enabled = pasteText.trim().isNotEmpty(), modifier = Modifier.weight(1f)) { onUsePaste() }
                }
            }

            ScanPanel.FORMULA -> Column(
                Modifier.fillMaxWidth().background(skin.card.copy(alpha = 0.8f), RoundedCornerShape(22.dp))
                    .border(1.dp, skin.line, RoundedCornerShape(22.dp)).padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                if (formulaPhotos.isNotEmpty()) {
                    Row(
                        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(vertical = 3.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        formulaPhotos.forEachIndexed { idx, bmp ->
                            Box(Modifier.size(76.dp)) {
                                Image(bmp.asImageBitmap(), null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(14.dp)))
                                PressBox(onClick = { onRemoveFormula(idx) }, modifier = Modifier.align(Alignment.TopEnd).offset(x = 4.dp, y = (-4).dp).size(20.dp), pressedScale = 0.86f) {
                                    Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.6f), CircleShape), contentAlignment = Alignment.Center) {
                                        SfIcon("xmark", tint = Color.White, size = 9.dp, strokeWidth = 2.4f)
                                    }
                                }
                            }
                        }
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("选择版本", color = skin.muted, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                        Row(
                            Modifier.fillMaxWidth().background(skin.deep, RoundedCornerShape(9.dp)).padding(2.dp),
                            horizontalArrangement = Arrangement.spacedBy(2.dp)
                        ) {
                            listOf("home" to "家庭厨房版", "factory" to "工厂版").forEach { (key, label) ->
                                val on = formulaVersion == key
                                PressBox(onClick = { onFormulaVersion(key) }, modifier = Modifier.weight(1f), pressedScale = 0.985f) {
                                    Box(
                                        Modifier.fillMaxWidth().height(34.dp).background(if (on) skin.card else Color.Transparent, RoundedCornerShape(7.dp)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(label, color = if (on) skin.ink else skin.muted, fontSize = 13.sp, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Medium)
                                    }
                                }
                            }
                        }
                    }
                }
                if (formulaError.isNotEmpty()) Text(formulaError, color = skin.danger, fontSize = 12.sp)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    ScanGhost("拍照一张", skin, Modifier.weight(1f), enabled = formulaPhotos.size < 3) { onFormulaCamera() }
                    ScanGhost("从相册选", skin, Modifier.weight(1f), enabled = formulaPhotos.size < 3) { onFormulaGallery() }
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    ScanGhost("取消", skin, Modifier.weight(1f)) { onPanel(ScanPanel.NONE) }
                    ScanPrimary("开始反推", skin, enabled = formulaPhotos.isNotEmpty(), modifier = Modifier.weight(1f)) { onStartFormula() }
                }
            }
        }
    }
}

@Composable
private fun EntryShotCard(icon: String, title: String, skin: Skin, modifier: Modifier = Modifier, onClick: () -> Unit) {
    PressBox(onClick = onClick, modifier = modifier, pressedScale = 0.985f) {
        Column(
            Modifier.fillMaxWidth().height(88.dp).softCard(skin, 20.dp, shadow = true),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterVertically)
        ) {
            SfIcon(icon, tint = skin.accent, size = 24.dp, strokeWidth = 1.7f)
            Text(title, color = skin.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
private fun EntryRowLabel(icon: String, title: String, skin: Skin, modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Box(Modifier.width(22.dp), contentAlignment = Alignment.CenterStart) {
            SfIcon(icon, tint = skin.accent, size = 18.dp, strokeWidth = 1.7f)
        }
        Text(title, color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
        SfIcon("chevron.right", tint = skin.muted.copy(alpha = 0.6f), size = 12.dp, strokeWidth = 2.2f)
    }
}

@Composable
private fun EntryRowCard(icon: String, title: String, skin: Skin, onClick: () -> Unit) {
    PressBox(onClick = onClick, modifier = Modifier.fillMaxWidth(), pressedScale = 0.985f) {
        Box(Modifier.fillMaxWidth().softCard(skin, 18.dp, shadow = true)) {
            EntryRowLabel(icon, title, skin, Modifier.padding(horizontal = 14.dp).height(54.dp))
        }
    }
}

@Composable
private fun ScanTextArea(value: String, onValueChange: (String) -> Unit, minHeight: androidx.compose.ui.unit.Dp, placeholder: String) {
    val skin = LocalSkin.current
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        textStyle = TextStyle(color = skin.ink, fontSize = 14.sp, lineHeight = 20.sp),
        cursorBrush = SolidColor(skin.accent),
        modifier = Modifier.fillMaxWidth().heightIn(min = minHeight)
            .background(skin.card, RoundedCornerShape(14.dp))
            .border(1.dp, skin.line, RoundedCornerShape(14.dp))
            .padding(8.dp),
        decorationBox = { inner ->
            Box(Modifier.fillMaxSize()) {
                if (value.isEmpty()) {
                    Text(placeholder, color = skin.muted.copy(alpha = 0.7f), fontSize = 14.sp, lineHeight = 20.sp, modifier = Modifier.padding(horizontal = 5.dp, vertical = 8.dp))
                }
                inner()
            }
        }
    )
}

@Composable
private fun ScanPrimary(title: String, skin: Skin, enabled: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    PressBox(onClick = onClick, enabled = enabled, modifier = modifier, pressedScale = 0.985f) {
        Box(
            Modifier.fillMaxWidth().height(48.dp)
                .background(if (enabled) skin.accent else skin.muted.copy(alpha = 0.45f), RoundedCornerShape(14.dp)),
            contentAlignment = Alignment.Center
        ) {
            Text(title, color = skin.onAccent, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
private fun ScanGhost(title: String, skin: Skin, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) {
    PressBox(onClick = onClick, enabled = enabled, modifier = modifier, pressedScale = 0.985f) {
        Box(
            Modifier.fillMaxWidth().height(44.dp).background(skin.card, RoundedCornerShape(14.dp))
                .border(1.dp, skin.line, RoundedCornerShape(14.dp)),
            contentAlignment = Alignment.Center
        ) {
            Text(title, color = if (enabled) skin.ink else skin.ink.copy(alpha = 0.45f), fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
private fun ScanRunningContent(
    mode: ScanMode, photos: List<Bitmap>, formulaPhotos: List<Bitmap>,
    runDone: Int, runTotal: Int, elapsed: Int, onCancel: () -> Unit
) {
    val skin = LocalSkin.current
    val title = when (mode) { ScanMode.FORMULA -> "正在反推料汁配方"; ScanMode.LINK -> "正在整理抖音图文"; else -> "正在识别菜谱" }
    val metaLeft = when (mode) {
        ScanMode.FORMULA -> "AI 正在读标签并核算配比"
        ScanMode.LINK -> "AI 正在读图整理"
        else -> if (runTotal > 1) "第 ${minOf(runDone + 1, runTotal)} 张正在认" else "正在读照片里的字"
    }
    val metaRight = if (mode == ScanMode.PHOTO && runTotal > 1) "已读完 $runDone / $runTotal 张" else "已用 $elapsed 秒"
    Column(
        Modifier.fillMaxSize().padding(horizontal = 16.dp).padding(bottom = 22.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Text(title, color = skin.ink, fontSize = 28.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif, modifier = Modifier.padding(top = 4.dp))
        if (mode == ScanMode.LINK) {
            Column(
                Modifier.fillMaxWidth().height(210.dp).lineCard(skin, 24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterVertically)
            ) {
                SfIcon("square.and.arrow.up", tint = skin.accent, size = 29.dp, strokeWidth = 1.8f)
                Text("抖音图文", color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            }
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                val preview = if (mode == ScanMode.FORMULA) formulaPhotos.firstOrNull() else photos.getOrNull(minOf(runDone, maxOf(0, photos.size - 1))) ?: photos.firstOrNull()
                if (preview != null) {
                    Image(
                        preview.asImageBitmap(), null, contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxWidth().height(240.dp)
                            .clip(RoundedCornerShape(24.dp)).border(1.dp, skin.line, RoundedCornerShape(24.dp))
                    )
                }
                if (mode == ScanMode.FORMULA && formulaPhotos.size > 1) {
                    ThumbnailProgressRow(formulaPhotos, done = -1, active = -1, caption = "已选 ${formulaPhotos.size} 张")
                } else if (mode == ScanMode.PHOTO && photos.size > 1) {
                    ThumbnailProgressRow(photos, done = runDone, active = runDone, caption = if (runDone > 0) "第 $runDone 张已读完" else "正在读第 1 张")
                }
            }
        }
        Spacer(Modifier.weight(1f))
        Column(
            Modifier.fillMaxWidth().softCard(skin, 24.dp, shadow = true).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(metaLeft, color = skin.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                Text(metaRight, color = skin.muted, fontSize = 12.sp)
            }
            if (mode == ScanMode.PHOTO && runTotal > 1) {
                val frac by animateFloatAsState(minOf(1f, runDone.toFloat() / maxOf(1, runTotal)), tween(350), label = "photoProgress")
                Box(Modifier.fillMaxWidth().height(4.dp).background(skin.accent.copy(alpha = 0.16f), CircleShape)) {
                    Box(Modifier.fillMaxWidth(frac).height(4.dp).background(skin.accent, CircleShape))
                }
            } else {
                FlowingProgressBar(skin)
            }
            PressBox(onClick = onCancel, modifier = Modifier.fillMaxWidth(), pressedScale = 0.985f) {
                Box(
                    Modifier.fillMaxWidth().height(44.dp).background(skin.card, RoundedCornerShape(14.dp))
                        .border(1.dp, skin.line, RoundedCornerShape(14.dp)),
                    contentAlignment = Alignment.Center
                ) { Text("取消", color = skin.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold) }
            }
        }
    }
}

@Composable
private fun ThumbnailProgressRow(images: List<Bitmap>, done: Int, active: Int, caption: String) {
    val skin = LocalSkin.current
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        images.forEachIndexed { index, bmp ->
            Box(Modifier.size(44.dp)) {
                Image(
                    bmp.asImageBitmap(), null, contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(10.dp))
                        .alpha(if (done >= 0 && index > done) 0.45f else 1f)
                        .border(2.dp, if (index == active) skin.accent else Color.Transparent, RoundedCornerShape(10.dp))
                )
                if (done >= 0 && index < done) {
                    Box(
                        Modifier.align(Alignment.BottomEnd).offset(x = 3.dp, y = 3.dp).size(16.dp).background(skin.accent, CircleShape),
                        contentAlignment = Alignment.Center
                    ) { SfIcon("checkmark", tint = skin.onAccent, size = 9.dp, strokeWidth = 2.6f) }
                }
            }
        }
        Text(caption, color = skin.muted, fontSize = 12.sp, modifier = Modifier.padding(start = 4.dp))
        Spacer(Modifier.weight(1f))
    }
}

@Composable
private fun FlowingProgressBar(skin: Skin) {
    val transition = rememberInfiniteTransition(label = "flow")
    val x by transition.animateFloat(initialValue = -0.36f, targetValue = 1.0f, animationSpec = infiniteRepeatable(tween(1500, easing = LinearEasing)), label = "x")
    BoxWithConstraints(Modifier.fillMaxWidth().height(4.dp).clip(CircleShape).background(skin.accent.copy(alpha = 0.16f))) {
        val barW = maxWidth * 0.36f
        Box(Modifier.offset(x = (maxWidth - barW) * x).width(barW).height(4.dp).background(skin.accent, CircleShape))
    }
}

@Composable
private fun ScanErrorContent(
    failMode: ScanMode, errorText: String,
    onRetry: () -> Unit, onCamera: () -> Unit, onGallery: () -> Unit, onCancel: () -> Unit
) {
    val skin = LocalSkin.current
    val title = when (failMode) { ScanMode.LINK -> "这个链接没认出来"; ScanMode.FORMULA -> "这份标签没认清楚"; else -> "这张没认清楚" }
    val defaultText = when (failMode) {
        ScanMode.FORMULA -> "换一张清楚点的配料表照片，或者把配料表和营养成分表分开拍。"
        ScanMode.LINK -> "换个链接，或者把图文截图发我识别。"
        else -> "换一张清楚一点的再试一次。"
    }
    Column(Modifier.fillMaxSize()) {
        Spacer(Modifier.weight(1f))
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Box(
                Modifier.size(64.dp).background(skin.card.copy(alpha = 0.84f), CircleShape).border(1.5.dp, skin.accent, CircleShape),
                contentAlignment = Alignment.Center
            ) { Text("!", color = skin.accent, fontSize = 26.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif) }
            Text(title, color = skin.ink, fontSize = 26.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
            Text(errorText.ifEmpty { defaultText }, color = skin.muted, fontSize = 14.sp, lineHeight = 21.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(horizontal = 24.dp))
        }
        Spacer(Modifier.weight(1f))
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            when (failMode) {
                ScanMode.FORMULA -> {
                    ScanPrimary("重新拍配料表", skin, enabled = true) { onRetry() }
                    ScanGhost("改用拍照识别", skin) { onCamera() }
                }
                ScanMode.LINK -> {
                    ScanPrimary("重新贴链接", skin, enabled = true) { onRetry() }
                    ScanGhost("改用拍照识别", skin) { onCamera() }
                }
                ScanMode.PHOTO -> {
                    ScanPrimary("重新拍一张", skin, enabled = true) { onCamera() }
                    ScanGhost("从相册换一张", skin) { onGallery() }
                }
            }
            PressBox(onClick = onCancel, modifier = Modifier.fillMaxWidth().padding(top = 6.dp), pressedScale = 0.96f) {
                Box(Modifier.fillMaxWidth().padding(vertical = 6.dp), contentAlignment = Alignment.Center) {
                    Text("取消", color = skin.muted, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                }
            }
        }
    }
}
