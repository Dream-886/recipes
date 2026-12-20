package cloud.aiyz.zhuoji.nativeapp.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color as AColor
import android.graphics.Paint
import android.graphics.Typeface
import android.os.Build
import android.provider.MediaStore
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import cloud.aiyz.zhuoji.nativeapp.data.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

fun recipeShareText(recipe: Recipe): String {
    // 与网页端 lib/format.js 的 asText 保持同一套复制文字。
    val lines = mutableListOf(recipe.title.ifEmpty { "未命名菜谱" })
    val meta = listOf(recipe.servings, recipe.time.takeIf { it.isNotBlank() }?.timeText() ?: "")
        .filter { it.isNotBlank() }.joinToString(" · ")
    if (meta.isNotBlank()) lines.add(meta)
    val ingredients = recipe.ingredients.filter { it.name.isNotBlank() }
    if (ingredients.isNotEmpty()) {
        lines.add(""); lines.add("【食材】")
        ingredients.forEach { item -> lines.add(if (item.amount.isBlank()) item.name else "${item.name} ${item.amount}") }
    }
    val steps = recipe.steps.filter { it.isNotEmpty() }
    if (steps.isNotEmpty()) {
        lines.add(""); lines.add("【做法】")
        steps.forEachIndexed { idx, step -> lines.add("${idx + 1}. $step") }
    }
    if (recipe.notes.isNotEmpty()) { lines.add(""); lines.add("【备注】"); lines.add(recipe.notes) }
    return lines.joinToString("\n")
}

// ── 菜谱长图：1:1 对照网页端 lib/share.js 的 renderRecipeImage() ──
// 750 宽、白底、左右 48 留白；右上角暖纸品牌小签；标题 + 份量耗时 +
// 食材（引导线）+ 做法（绿色圆点序号）+ 备注；高度随内容自适应。
private const val SHARE_W = 750f
private const val SHARE_PAD = 48f
private const val SHARE_CONTENT_W = SHARE_W - SHARE_PAD * 2

private fun shareTextWidth(paint: Paint, text: String): Float = paint.measureText(text)

private fun drawTopText(canvas: Canvas, text: String, x: Float, top: Float, paint: Paint) {
    val fm = paint.fontMetrics
    canvas.drawText(text, x, top - fm.top, paint)
}

private fun trackedWidth(paint: Paint, text: String, tracking: Float): Float {
    if (text.isEmpty()) return 0f
    var total = 0f
    for (ch in text) total += paint.measureText(ch.toString()) + tracking
    return maxOf(0f, total - tracking)
}

private fun drawTracked(canvas: Canvas, text: String, x: Float, top: Float, paint: Paint, tracking: Float) {
    val baseline = top - paint.fontMetrics.top
    var cursor = x
    for (ch in text) {
        val part = ch.toString()
        canvas.drawText(part, cursor, baseline, paint)
        cursor += paint.measureText(part) + tracking
    }
}

/// 与网页端 wrapText 完全同规则：英文/数字整词不拆，中文按字断，标点不站行首。
private fun shareWrap(text: String, maxWidth: Float, paint: Paint): List<String> {
    if (text.isEmpty()) return listOf("")
    val lines = mutableListOf<String>()
    var current = ""
    var wordStart = -1
    val wordChars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,%()-"
    val noLineStart = "，。、；：！？）】」』%…"
    fun push(line: String) { if (line.isNotEmpty()) lines.add(line) }
    for (ch in text) {
        val word = wordChars.contains(ch)
        if (word && wordStart < 0) wordStart = current.length
        if (!word) wordStart = -1
        current += ch
        if (paint.measureText(current) <= maxWidth) continue
        if (word && wordStart > 0) {
            val head = current.substring(0, wordStart)
            val tail = current.substring(wordStart)
            push(head)
            current = tail
            continue
        }
        if (noLineStart.contains(current.last())) {
            push(current)
            current = ""
            continue
        }
        val overflow = current.last().toString()
        val rest = current.dropLast(1)
        push(rest)
        current = overflow
    }
    push(current)
    return if (lines.isEmpty()) listOf("") else lines
}

private sealed class ShareItem {
    data class Title(val lines: List<String>, val y: Float) : ShareItem()
    data class Meta(val lines: List<String>, val y: Float) : ShareItem()
    data class Heading(val text: String, val y: Float) : ShareItem()
    data class Ingredient(val name: String, val amount: String, val y: Float) : ShareItem()
    data class Step(val index: Int, val lines: List<String>, val y: Float) : ShareItem()
    data class Note(val lines: List<String>, val y: Float) : ShareItem()
}

fun buildRecipeShareBitmap(recipe: Recipe): Bitmap {
    val ink = AColor.parseColor("#111111")
    val metaGray = AColor.parseColor("#8A8A8E")
    val itemInk = AColor.parseColor("#333333")
    val secondGray = AColor.parseColor("#666666")
    val stepInk = AColor.parseColor("#222222")
    val noteGray = AColor.parseColor("#666666")
    val titleP = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ink; textSize = 46f; typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD) }
    val metaP = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = metaGray; textSize = 26f }
    val headingP = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ink; textSize = 30f; typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD) }
    val itemP = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = itemInk; textSize = 28f }
    val stepP = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = stepInk; textSize = 28f }
    val noteP = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = noteGray; textSize = 25f }
    val amountP = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = secondGray; textSize = 28f; textAlign = Paint.Align.RIGHT }

    // 右上角暖纸品牌小签尺寸（和网页端 brandSize 同一套字号）
    val nameP = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ink; textSize = 34f; typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD) }
    val lineP = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = metaGray; textSize = 16f }
    val nameW = trackedWidth(nameP, "灼记", 5f)
    val lineW = maxOf(trackedWidth(lineP, "百味配方", 1.5f), trackedWidth(lineP, "一同共享", 1.5f))
    val brandTextW = maxOf(nameW, lineW)
    val brandTextH = 34f * 1.15f + 5f + 16f * 1.45f * 2f
    val brandW = 14f + 56f + 14f + brandTextW + 18f
    val brandH = maxOf(56f, brandTextH) + 13f * 2f

    val items = mutableListOf<ShareItem>()
    var y = 0f
    val titleLines = shareWrap(recipe.title.ifEmpty { "未命名菜谱" }, maxOf(120f, SHARE_CONTENT_W - brandW - 24f), titleP)
    items.add(ShareItem.Title(titleLines, y))
    y += titleLines.size * 46f * 1.4f

    val metaText = listOf(recipe.servings, recipe.time.takeIf { it.isNotBlank() }?.timeText() ?: "")
        .filter { it.isNotBlank() }.joinToString(" · ")
    if (metaText.isNotBlank()) {
        val lines = shareWrap(metaText, SHARE_CONTENT_W, metaP)
        items.add(ShareItem.Meta(lines, y))
        y += lines.size * 26f * 1.6f
    }

    val ingredients = recipe.ingredients.filter { it.name.isNotBlank() }
    if (ingredients.isNotEmpty()) {
        if (y > 0f) y += 26f
        items.add(ShareItem.Heading("食材", y))
        y += 30f * 1.6f + 26f
        for (item in ingredients) {
            items.add(ShareItem.Ingredient(item.name, item.amount, y))
            y += 28f * 1.75f
        }
    }

    val steps = recipe.steps.filter { it.isNotEmpty() }
    if (steps.isNotEmpty()) {
        if (y > 0f) y += 26f
        items.add(ShareItem.Heading("做法", y))
        y += 30f * 1.6f + 26f
        steps.forEachIndexed { idx, step ->
            val lines = shareWrap(step, SHARE_CONTENT_W - 46f, stepP)
            items.add(ShareItem.Step(idx + 1, lines, y))
            y += lines.size * 28f * 1.75f
        }
    }

    if (recipe.notes.isNotEmpty()) {
        if (y > 0f) y += 26f
        items.add(ShareItem.Heading("备注", y))
        y += 30f * 1.6f + 26f
        val lines = shareWrap(recipe.notes, SHARE_CONTENT_W, noteP)
        items.add(ShareItem.Note(lines, y))
        y += lines.size * 25f * 1.7f
    }

    val height = maxOf(600f, kotlin.math.ceil(y + SHARE_PAD * 2)).toInt()
    val bmp = Bitmap.createBitmap(SHARE_W.toInt(), height, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    c.drawColor(AColor.WHITE)

    // 品牌小签
    val bx = SHARE_W - SHARE_PAD - brandW
    val by = SHARE_PAD
    val brandRect = android.graphics.RectF(bx, by, bx + brandW, by + brandH)
    c.drawRoundRect(brandRect, 20f, 20f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = AColor.parseColor("#F7F5F1") })
    c.drawRoundRect(brandRect, 20f, 20f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = AColor.parseColor("#ECECEC"); style = Paint.Style.STROKE; strokeWidth = 1f })
    val logoLeft = bx + 14f
    val logoTop = by + (brandH - 56f) / 2f
    val logoRect = android.graphics.RectF(logoLeft, logoTop, logoLeft + 56f, logoTop + 56f)
    c.drawRoundRect(logoRect, 15f, 15f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ink })
    val stampP = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = AColor.WHITE; textSize = 34f
        typeface = Typeface.create(Typeface.SERIF, Typeface.BOLD); textAlign = Paint.Align.CENTER
    }
    val stampFm = stampP.fontMetrics
    c.drawText("灼", logoRect.centerX(), logoRect.centerY() - (stampFm.ascent + stampFm.descent) / 2f + 1f, stampP)
    val textX = logoRect.right + 14f
    var ty = by + (brandH - brandTextH) / 2f
    drawTracked(c, "灼记", textX, ty, nameP, 5f)
    ty += 34f * 1.15f + 5f
    drawTracked(c, "百味配方", textX, ty, lineP, 1.5f)
    ty += 16f * 1.45f
    drawTracked(c, "一同共享", textX, ty, lineP, 1.5f)

    for (item in items) {
        when (item) {
            is ShareItem.Title -> item.lines.forEachIndexed { i, line ->
                drawTopText(c, line, SHARE_PAD, SHARE_PAD + item.y + i * 46f * 1.4f, titleP)
            }
            is ShareItem.Meta -> item.lines.forEachIndexed { i, line ->
                drawTopText(c, line, SHARE_PAD, SHARE_PAD + item.y + i * 26f * 1.6f, metaP)
            }
            is ShareItem.Heading -> drawTopText(c, item.text, SHARE_PAD, SHARE_PAD + item.y, headingP)
            is ShareItem.Ingredient -> {
                val top = SHARE_PAD + item.y
                drawTopText(c, item.name, SHARE_PAD, top, itemP)
                val nameWidth = itemP.measureText(item.name)
                val amountWidth = itemP.measureText(item.amount)
                val lineStart = SHARE_PAD + nameWidth + 16f
                val lineEnd = SHARE_W - SHARE_PAD - amountWidth - 16f
                if (lineEnd > lineStart) {
                    val ly = top + 28f * 0.72f
                    c.drawLine(lineStart, ly, lineEnd, ly, Paint().apply { color = AColor.parseColor("#E5E5E5"); strokeWidth = 1f; style = Paint.Style.STROKE })
                }
                if (item.amount.isNotEmpty()) {
                    c.drawText(item.amount, SHARE_W - SHARE_PAD, top - amountP.fontMetrics.top, amountP)
                }
            }
            is ShareItem.Step -> {
                val top = SHARE_PAD + item.y
                val radius = 15f
                val cx = SHARE_PAD + radius
                val cy = top + 28f * 0.62f
                c.drawCircle(cx, cy, radius, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = AColor.parseColor("#07C160") })
                val numP = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    color = AColor.WHITE; textSize = 16f; textAlign = Paint.Align.CENTER
                    typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                }
                val nfm = numP.fontMetrics
                c.drawText(item.index.toString(), cx, cy - (nfm.ascent + nfm.descent) / 2f + 1f, numP)
                val textLeft = SHARE_PAD + radius * 2f + 16f
                item.lines.forEachIndexed { row, line ->
                    drawTopText(c, line, textLeft, top + row * 28f * 1.75f, stepP)
                }
            }
            is ShareItem.Note -> item.lines.forEachIndexed { i, line ->
                drawTopText(c, line, SHARE_PAD, SHARE_PAD + item.y + i * 25f * 1.7f, noteP)
            }
        }
    }
    return bmp
}

@Composable
fun RecipeShareScreen(recipe: Recipe, onBack: () -> Unit) {
    val skin = LocalSkin.current
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var bitmap by remember { mutableStateOf<Bitmap?>(null) }
    var building by remember { mutableStateOf(true) }
    var message by remember { mutableStateOf("") }

    LaunchedEffect(recipe.id) {
        bitmap = withContext(Dispatchers.Default) { buildRecipeShareBitmap(recipe) }
        building = false
    }

    fun showMsg(text: String) { message = text; toast(text); scope.launch { kotlinx.coroutines.delay(2000); if (message == text) message = "" } }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "分享这道菜", backLabel = "菜谱详情", onBack = onBack)
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
                val bmp = bitmap
                if (bmp != null) {
                    Image(bmp.asImageBitmap(), "菜谱长图预览", contentScale = ContentScale.Fit, modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).border(1.dp, skin.line, RoundedCornerShape(20.dp)))
                } else {
                    Column(Modifier.fillMaxWidth().height(320.dp).softCard(skin, 20.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                        if (building) CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp)
                        Text(if (building) "正在生成菜谱长图…" else "图片生成失败，可以用下面的文字方式分享。", color = skin.muted, fontSize = 13.sp, modifier = Modifier.padding(top = 10.dp))
                    }
                }
                PrimaryButton("分享图片", enabled = bitmap != null, modifier = Modifier.fillMaxWidth(), onClick = {
                    val b = bitmap ?: return@PrimaryButton
                    try {
                        val dir = File(ctx.cacheDir, "share").apply { mkdirs() }
                        val file = File(dir, "recipe_${System.currentTimeMillis()}.png")
                        file.outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) }
                        val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", file)
                        val intent = Intent(Intent.ACTION_SEND).apply {
                            type = "image/png"
                            putExtra(Intent.EXTRA_STREAM, uri)
                            putExtra(Intent.EXTRA_TEXT, recipeShareText(recipe))
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        ctx.startActivity(Intent.createChooser(intent, "分享菜谱"))
                    } catch (e: Exception) { showMsg("分享失败，可以试试保存或复制文字") }
                })
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    GhostButton("保存到本地", enabled = bitmap != null, modifier = Modifier.weight(1f), onClick = {
                        val b = bitmap ?: return@GhostButton
                        val ok = saveRecipeBitmap(ctx, b)
                        showMsg(if (ok) "菜谱长图已保存到相册" else "保存失败，可以截屏保存")
                    })
                    GhostButton("复制文字", modifier = Modifier.weight(1f), onClick = {
                        val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                        cm.setPrimaryClip(ClipData.newPlainText("灼记菜谱", recipeShareText(recipe)))
                        showMsg("菜谱文字已复制")
                    })
                }
                Spacer(Modifier.height(20.dp))
            }
        }
    }
}

private fun saveRecipeBitmap(ctx: Context, bitmap: Bitmap): Boolean {
    return try {
        if (Build.VERSION.SDK_INT >= 29) {
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, "zhuoji-recipe-${System.currentTimeMillis()}.png")
                put(MediaStore.Images.Media.MIME_TYPE, "image/png")
                put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/灼记")
            }
            val uri = ctx.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return false
            ctx.contentResolver.openOutputStream(uri)?.use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
            true
        } else false
    } catch (e: Exception) { false }
}
