package cloud.aiyz.zhuoji.nativeapp.ui

import android.graphics.Bitmap
import android.util.Base64
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.*
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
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
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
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
            if (e.code == "timeout" || e.status == 504) return "AI 想太久了，稍后再试一次"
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
        phase = ScanPhase.ENTRY
        photos = emptyList(); runDone = 0; runTotal = 0
    }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "识别配方", onBack = {
                when {
                    phase == ScanPhase.RUNNING -> cancelRun()
                    phase == ScanPhase.ERROR -> resetToEntry(if (failMode == ScanMode.LINK) ScanPanel.LINK else if (failMode == ScanMode.FORMULA) ScanPanel.FORMULA else ScanPanel.NONE)
                    panel != ScanPanel.NONE -> panel = ScanPanel.NONE
                    else -> onBack()
                }
            })
            AnimatedContent(
                targetState = phase,
                transitionSpec = {
                    (slideInVertically(tween(260)) { 24 } + fadeIn(tween(260))) togetherWith (fadeOut(tween(180)))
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
                    ScanPhase.RUNNING -> ScanRunningContent(mode, photos, runDone, runTotal, elapsed, onCancel = { cancelRun() })
                    ScanPhase.ERROR -> ScanErrorContent(failMode, errorText, onRetry = {
                        resetToEntry(if (failMode == ScanMode.LINK) ScanPanel.LINK else if (failMode == ScanMode.FORMULA) ScanPanel.FORMULA else ScanPanel.NONE)
                    }, onCamera = { camera() }, onGallery = { gallery() }, onBack = onBack)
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
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 24.dp)) {
        when (panel) {
            ScanPanel.NONE -> {
                Column(Modifier.fillMaxWidth().softCard(skin, 24.dp).padding(18.dp)) {
                    Text("✦ AI 识别", color = skin.accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.background(skin.accentSoft, CircleShape).padding(horizontal = 10.dp, vertical = 5.dp))
                    Text("拍张照片或贴个链接，\n我来整理成菜谱", color = skin.ink, fontSize = 25.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif, lineHeight = 34.sp, modifier = Modifier.padding(top = 12.dp))
                }
                Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    ScanShotCard("拍照识别", Icons.Filled.PhotoCamera, Modifier.weight(1f), onCamera)
                    ScanShotCard("从相册选", Icons.Filled.PhotoLibrary, Modifier.weight(1f), onGallery)
                }
                EntryRow("抖音图文链接", Icons.Filled.Link, Modifier.padding(top = 12.dp)) { onPanel(ScanPanel.LINK) }
                EntryRow("拍配料表反推料汁", Icons.Filled.Science, Modifier.padding(top = 12.dp)) { onPanel(ScanPanel.FORMULA) }
                Row(Modifier.fillMaxWidth().padding(vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                    HorizontalDivider(Modifier.weight(1f), color = skin.line)
                    Text("或", color = skin.muted, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 10.dp))
                    HorizontalDivider(Modifier.weight(1f), color = skin.line)
                }
                EntryRow("粘贴文字整理", Icons.Filled.Edit, Modifier.padding(top = 2.dp)) { onPanel(ScanPanel.PASTE) }
                EntryRow("直接手动录入", Icons.Filled.Add, Modifier.padding(top = 12.dp)) { onDirectManual() }
            }
            ScanPanel.LINK -> {
                Column(Modifier.fillMaxWidth().softCard(skin, 22.dp).padding(16.dp)) {
                    Text("抖音图文链接", color = skin.ink, fontSize = 20.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
                    Text("贴分享链接或整段分享文案，AI 会读取图文整理成菜谱（目前支持图文帖）。", color = skin.muted, fontSize = 13.sp, lineHeight = 20.sp, modifier = Modifier.padding(top = 8.dp))
                    ZField(value = linkText, onValueChange = onLinkText, placeholder = "粘贴抖音分享链接或文案", modifier = Modifier.padding(top = 14.dp), singleLine = false, minHeight = 100.dp)
                    if (linkError.isNotEmpty()) Text(linkError, color = skin.danger, fontSize = 13.sp, modifier = Modifier.padding(top = 8.dp))
                    PrimaryButton("开始整理", onClick = onStartLink, modifier = Modifier.padding(top = 14.dp))
                    GhostButton("取消", onClick = { onPanel(ScanPanel.NONE) }, modifier = Modifier.padding(top = 10.dp))
                }
            }
            ScanPanel.PASTE -> {
                Column(Modifier.fillMaxWidth().softCard(skin, 22.dp).padding(16.dp)) {
                    Text("粘贴文字整理", color = skin.ink, fontSize = 20.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
                    Text("把配方文字整段贴进来，本地自动整理成食材和步骤。", color = skin.muted, fontSize = 13.sp, lineHeight = 20.sp, modifier = Modifier.padding(top = 8.dp))
                    ZField(value = pasteText, onValueChange = onPasteText, placeholder = "例如：\n番茄牛腩（2人份）\n食材：牛腩 500克、番茄 2个\n步骤：\n1. 牛腩焯水…", modifier = Modifier.padding(top = 14.dp), singleLine = false, minHeight = 180.dp)
                    if (pasteError.isNotEmpty()) Text(pasteError, color = skin.danger, fontSize = 13.sp, modifier = Modifier.padding(top = 8.dp))
                    PrimaryButton("整理成菜谱", onClick = onUsePaste, modifier = Modifier.padding(top = 14.dp))
                    GhostButton("取消", onClick = { onPanel(ScanPanel.NONE) }, modifier = Modifier.padding(top = 10.dp))
                }
            }
            ScanPanel.FORMULA -> {
                Column(Modifier.fillMaxWidth().softCard(skin, 22.dp).padding(16.dp)) {
                    Text("拍配料表反推料汁", color = skin.ink, fontSize = 20.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
                    Text("拍瓶身或包装上的配料表（最多 3 张），AI 反推出可复刻的料汁配方。", color = skin.muted, fontSize = 13.sp, lineHeight = 20.sp, modifier = Modifier.padding(top = 8.dp))
                    Row(Modifier.padding(top = 12.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        formulaPhotos.forEachIndexed { idx, bmp ->
                            Box(Modifier.size(76.dp)) {
                                Image(bmp.asImageBitmap(), null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(12.dp)))
                                PressBox(onClick = { onRemoveFormula(idx) }, modifier = Modifier.align(Alignment.TopEnd).size(20.dp), pressedScale = 0.85f) {
                                    Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.55f), CircleShape), contentAlignment = Alignment.Center) { Icon(Icons.Filled.Close, "删除", tint = Color.White, modifier = Modifier.size(12.dp)) }
                                }
                            }
                        }
                        if (formulaPhotos.size < 3) {
                            PressBox(onClick = onFormulaCamera, modifier = Modifier.size(76.dp), pressedScale = 0.95f) {
                                Column(Modifier.fillMaxSize().background(skin.card, RoundedCornerShape(12.dp)).border(1.dp, skin.line, RoundedCornerShape(12.dp)), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                                    Icon(Icons.Filled.PhotoCamera, null, tint = skin.accent, modifier = Modifier.size(20.dp)); Text("拍照", color = skin.muted, fontSize = 11.sp)
                                }
                            }
                            PressBox(onClick = onFormulaGallery, modifier = Modifier.size(76.dp), pressedScale = 0.95f) {
                                Column(Modifier.fillMaxSize().background(skin.card, RoundedCornerShape(12.dp)).border(1.dp, skin.line, RoundedCornerShape(12.dp)), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                                    Icon(Icons.Filled.PhotoLibrary, null, tint = skin.accent, modifier = Modifier.size(20.dp)); Text("相册", color = skin.muted, fontSize = 11.sp)
                                }
                            }
                        }
                    }
                    Text("版本", color = skin.muted, fontSize = 12.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(top = 14.dp, bottom = 6.dp))
                    Row(Modifier.fillMaxWidth().background(skin.deep, RoundedCornerShape(12.dp)).padding(3.dp)) {
                        listOf("home" to "家庭厨房版", "factory" to "工厂版").forEach { (key, label) ->
                            val on = formulaVersion == key
                            PressBox(onClick = { onFormulaVersion(key) }, modifier = Modifier.weight(1f), pressedScale = 0.98f) {
                                Box(Modifier.fillMaxWidth().height(36.dp).background(if (on) skin.card else Color.Transparent, RoundedCornerShape(9.dp)), contentAlignment = Alignment.Center) {
                                    Text(label, color = if (on) skin.ink else skin.muted, fontSize = 13.sp, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal)
                                }
                            }
                        }
                    }
                    if (formulaError.isNotEmpty()) Text(formulaError, color = skin.danger, fontSize = 13.sp, modifier = Modifier.padding(top = 8.dp))
                    PrimaryButton("开始反推", onClick = onStartFormula, modifier = Modifier.padding(top = 14.dp))
                    GhostButton("取消", onClick = { onPanel(ScanPanel.NONE) }, modifier = Modifier.padding(top = 10.dp))
                }
            }
        }
    }
}

@Composable
private fun ScanShotCard(title: String, icon: androidx.compose.ui.graphics.vector.ImageVector, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val skin = LocalSkin.current
    PressBox(onClick = onClick, modifier = modifier, pressedScale = 0.97f) {
        Column(Modifier.fillMaxWidth().height(88.dp).softCard(skin, 20.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            Icon(icon, null, tint = skin.accent, modifier = Modifier.size(24.dp))
            Text(title, color = skin.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 7.dp))
        }
    }
}

@Composable
private fun EntryRow(title: String, icon: androidx.compose.ui.graphics.vector.ImageVector, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val skin = LocalSkin.current
    PressBox(onClick = onClick, modifier = modifier.fillMaxWidth(), pressedScale = 0.99f) {
        Row(Modifier.fillMaxWidth().height(54.dp).softCard(skin).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, null, tint = skin.accent, modifier = Modifier.size(19.dp))
            Text(title, color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f).padding(start = 12.dp))
            Icon(Icons.Filled.KeyboardArrowRight, null, tint = skin.muted.copy(alpha = 0.5f), modifier = Modifier.size(18.dp))
        }
    }
}

@Composable
private fun ScanRunningContent(mode: ScanMode, photos: List<Bitmap>, runDone: Int, runTotal: Int, elapsed: Int, onCancel: () -> Unit) {
    val skin = LocalSkin.current
    val title = when (mode) { ScanMode.FORMULA -> "正在反推料汁配方"; ScanMode.LINK -> "正在整理抖音图文"; else -> "正在识别菜谱" }
    val metaLeft = when (mode) {
        ScanMode.FORMULA -> "AI 正在读标签并核算配比"
        ScanMode.LINK -> "AI 正在读图整理"
        else -> if (runTotal > 1) "第 ${minOf(runDone + 1, runTotal)} 张正在认" else "正在读照片里的字"
    }
    val metaRight = if (mode == ScanMode.PHOTO && runTotal > 1) "已读完 $runDone / $runTotal 张" else "已用 $elapsed 秒"
    Column(Modifier.fillMaxSize().padding(horizontal = 16.dp).padding(bottom = 22.dp)) {
        Text(title, color = skin.ink, fontSize = 28.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif, modifier = Modifier.padding(top = 4.dp, bottom = 16.dp))
        if (mode == ScanMode.LINK) {
            Column(Modifier.fillMaxWidth().height(210.dp).softCard(skin, 24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                Icon(Icons.Filled.Share, null, tint = skin.accent, modifier = Modifier.size(30.dp))
                Text("抖音图文", color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 10.dp))
            }
        } else {
            val bmp = photos.getOrNull(minOf(runDone, maxOf(0, photos.size - 1))) ?: photos.firstOrNull()
            if (bmp != null) {
                Image(bmp.asImageBitmap(), null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxWidth().height(240.dp).clip(RoundedCornerShape(24.dp)).border(1.dp, skin.line, RoundedCornerShape(24.dp)))
                if (runTotal > 1) {
                    Row(Modifier.padding(top = 10.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        photos.forEachIndexed { idx, item ->
                            Box(Modifier.size(44.dp)) {
                                Image(item.asImageBitmap(), null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(10.dp)).border(if (idx == runDone) 2.dp else 1.dp, if (idx == runDone) skin.accent else skin.line, RoundedCornerShape(10.dp)))
                                if (idx < runDone) Box(Modifier.align(Alignment.BottomEnd).size(15.dp).background(skin.accent, CircleShape), contentAlignment = Alignment.Center) { Icon(Icons.Filled.Check, null, tint = skin.onAccent, modifier = Modifier.size(9.dp)) }
                            }
                        }
                    }
                    Text(if (runDone > 0) "第 $runDone 张已读完" else "正在读第 1 张", color = skin.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
                }
            }
        }
        Spacer(Modifier.weight(1f))
        Column(Modifier.fillMaxWidth().softCard(skin, 24.dp).padding(16.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(metaLeft, color = skin.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                Text(metaRight, color = skin.muted, fontSize = 12.sp)
            }
            Spacer(Modifier.height(12.dp))
            if (mode == ScanMode.PHOTO && runTotal > 1) {
                Box(Modifier.fillMaxWidth().height(4.dp).background(skin.accent.copy(alpha = 0.16f), CircleShape)) {
                    Box(Modifier.fillMaxWidth(minOf(1f, runDone.toFloat() / maxOf(1, runTotal))).height(4.dp).background(skin.accent, CircleShape))
                }
            } else {
                FlowingProgressBar(skin)
            }
            Spacer(Modifier.height(14.dp))
            GhostButton("取消", onClick = onCancel)
        }
    }
}

@Composable
private fun FlowingProgressBar(skin: Skin) {
    val transition = rememberInfiniteTransition(label = "flow")
    val x by transition.animateFloat(initialValue = -0.36f, targetValue = 1.0f, animationSpec = infiniteRepeatable(tween(1300, easing = LinearEasing)), label = "x")
    BoxWithConstraints(Modifier.fillMaxWidth().height(4.dp).clip(CircleShape).background(skin.accent.copy(alpha = 0.16f))) {
        val barW = maxWidth * 0.36f
        Box(Modifier.offset(x = (maxWidth - barW) * x).width(barW).height(4.dp).background(skin.accent, CircleShape))
    }
}

@Composable
private fun ScanErrorContent(failMode: ScanMode, errorText: String, onRetry: () -> Unit, onCamera: () -> Unit, onGallery: () -> Unit, onBack: () -> Unit) {
    val skin = LocalSkin.current
    val title = when (failMode) { ScanMode.LINK -> "这篇图文没认出来"; ScanMode.FORMULA -> "这份标签没认出来"; else -> "这张照片没认出来" }
    Column(Modifier.fillMaxSize().padding(horizontal = 16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Spacer(Modifier.weight(1f))
        Box(Modifier.size(64.dp).background(skin.card.copy(alpha = 0.86f), CircleShape).border(1.5.dp, skin.accent, CircleShape), contentAlignment = Alignment.Center) {
            Text("!", color = skin.accent, fontSize = 26.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
        }
        Text(title, color = skin.ink, fontSize = 25.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif, modifier = Modifier.padding(top = 14.dp))
        Text(errorText.ifEmpty { "换一张清楚一点的照片再试试" }, color = skin.muted, fontSize = 14.sp, lineHeight = 21.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 10.dp, start = 16.dp, end = 16.dp))
        Spacer(Modifier.weight(1f))
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            when (failMode) {
                ScanMode.LINK -> {
                    PrimaryButton("重新贴链接", onClick = onRetry)
                    GhostButton("改用拍照识别", onClick = onCamera)
                }
                ScanMode.FORMULA -> {
                    PrimaryButton("重新拍配料表", onClick = onRetry)
                    GhostButton("改用拍照识别", onClick = onCamera)
                }
                else -> {
                    PrimaryButton("重新选照片", onClick = onGallery)
                    GhostButton("换个方式识别", onClick = onRetry)
                }
            }
            PressBox(onClick = onBack, modifier = Modifier.fillMaxWidth(), pressedScale = 0.98f) {
                Text("先不识别了", color = skin.muted, fontSize = 13.sp, modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp), textAlign = TextAlign.Center)
            }
        }
        Spacer(Modifier.height(24.dp))
    }
}
