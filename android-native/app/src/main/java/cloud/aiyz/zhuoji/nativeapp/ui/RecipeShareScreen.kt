package cloud.aiyz.zhuoji.nativeapp.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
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
import java.net.URL

fun recipeShareText(recipe: Recipe): String {
    val lines = mutableListOf(recipe.title)
    val meta = listOfNotNull(
        recipe.time.takeIf { it.isNotBlank() }?.timeText(),
        recipe.servings.takeIf { it.isNotBlank() },
        recipe.authorName.takeIf { it.isNotBlank() }
    ).joinToString(" · ")
    if (meta.isNotBlank()) lines.add(meta)
    if (recipe.ingredients.isNotEmpty()) {
        lines.add(""); lines.add("【食材】")
        recipe.ingredients.forEach { lines.add("- ${it.name} ${it.amount}".trim()) }
    }
    if (recipe.steps.isNotEmpty()) {
        lines.add(""); lines.add("【做法】")
        recipe.steps.forEachIndexed { idx, s -> lines.add("${idx + 1}. $s") }
    }
    if (recipe.notes.isNotBlank()) { lines.add(""); lines.add("【备注】"); lines.add(recipe.notes) }
    lines.add(""); lines.add("—— 来自灼记 app.aiyz.cloud")
    return lines.joinToString("\n")
}

private fun drawWrapped(canvas: Canvas, text: String, x: Float, startY: Float, maxWidth: Float, paint: Paint, maxLines: Int = 99, lineHeight: Float = 36f): Float {
    var y = startY
    var line = ""
    var lines = 0
    for (ch in text) {
        val next = line + ch
        if (paint.measureText(next) > maxWidth && line.isNotEmpty()) {
            canvas.drawText(line, x, y, paint)
            lines += 1
            if (lines >= maxLines) return y
            line = ch.toString()
            y += lineHeight
        } else line = next
    }
    if (line.isNotEmpty()) { canvas.drawText(line, x, y, paint); y += lineHeight }
    return y
}

fun buildRecipeShareBitmap(recipe: Recipe, cover: Bitmap?): Bitmap {
    val w = 1080; val h = 1350
    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    c.drawColor(AColor.parseColor("#F7F5F1"))
    var y = 64f
    if (cover != null) {
        val rectH = 430f
        val scale = maxOf(w.toFloat() / cover.width, rectH / cover.height)
        val dw = cover.width * scale; val dh = cover.height * scale
        c.save()
        c.clipRect(0f, 0f, w.toFloat(), rectH)
        c.drawBitmap(cover, (w - dw) / 2f, (rectH - dh) / 2f, null)
        c.restore()
        y = 468f
    }
    val accent = AColor.parseColor("#B35A36")
    val ink = AColor.parseColor("#2B1B12")
    val muted = AColor.parseColor("#8A7C72")
    val brand = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = accent; textSize = 34f; typeface = Typeface.create(Typeface.SERIF, Typeface.BOLD) }
    c.drawText("灼 记", 72f, y + 34f, brand)
    val slogan = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = muted; textSize = 22f; typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD) }
    c.drawText("百味配方 · 一同共享", 250f, y + 32f, slogan)
    y += 70f
    val titleP = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ink; textSize = 52f; typeface = Typeface.create(Typeface.SERIF, Typeface.BOLD) }
    y = drawWrapped(c, recipe.title, 72f, y + 44f, 936f, titleP, 2, 66f)
    y += 14f
    val meta = listOfNotNull(recipe.time.takeIf { it.isNotBlank() }?.timeText(), recipe.servings.takeIf { it.isNotBlank() }, recipe.authorName.takeIf { it.isNotBlank() }).joinToString(" · ")
    if (meta.isNotBlank()) {
        val metaP = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = accent; textSize = 26f; typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD) }
        c.drawText(meta, 72f, y, metaP)
        y += 44f
    }
    val line = Paint().apply { color = AColor.parseColor("#DCD5C8"); strokeWidth = 2f }
    c.drawLine(72f, y, 1008f, y, line)
    y += 44f
    if (recipe.ingredients.isNotEmpty()) {
        val hP = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ink; textSize = 30f; typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD) }
        c.drawText("食材", 72f, y, hP); y += 42f
        val itemP = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ink; textSize = 25f }
        val amtP = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = muted; textSize = 25f; textAlign = Paint.Align.RIGHT }
        recipe.ingredients.take(6).forEach { ing ->
            c.drawText("· ${ing.name}", 72f, y, itemP)
            c.drawText(ing.amount, 1008f, y, amtP)
            y += 38f
        }
        if (recipe.ingredients.size > 6) {
            val more = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = muted; textSize = 22f }
            c.drawText("等共 ${recipe.ingredients.size} 种食材", 72f, y, more); y += 36f
        }
        y += 16f
    }
    if (recipe.steps.isNotEmpty()) {
        val hP = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ink; textSize = 30f; typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD) }
        c.drawText("做法", 72f, y, hP); y += 42f
        val stepP = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ink; textSize = 24f }
        for ((idx, step) in recipe.steps.take(4).withIndex()) {
            if (1260f - y < 50f) break
            y = drawWrapped(c, "${idx + 1}. $step", 72f, y, 936f, stepP, 2, 34f)
            y += 6f
        }
    }
    val foot = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = muted; textSize = 22f; typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD) }
    c.drawText("灼记 · app.aiyz.cloud", 72f, 1302f, foot)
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
        val cover = withContext(Dispatchers.IO) {
            try {
                val url = Api.photoUrl(recipe.coverId, false) ?: return@withContext null
                val conn = URL(url).openConnection()
                conn.connectTimeout = 8000; conn.readTimeout = 10000
                conn.getInputStream().use { BitmapFactory.decodeStream(it) }
            } catch (e: Exception) { null }
        }
        bitmap = withContext(Dispatchers.Default) { buildRecipeShareBitmap(recipe, cover) }
        building = false
    }

    fun showMsg(text: String) { message = text; toast(text); scope.launch { kotlinx.coroutines.delay(2000); if (message == text) message = "" } }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "分享这道菜", onBack = onBack)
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
