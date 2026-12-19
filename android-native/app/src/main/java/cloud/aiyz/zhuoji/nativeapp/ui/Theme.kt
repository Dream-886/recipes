package cloud.aiyz.zhuoji.nativeapp.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import android.widget.Toast
import android.content.Context

data class Skin(
    val id: String, val name: String,
    val bg: Color, val bgBottom: Color, val deep: Color,
    val card: Color, val cardStroke: Color,
    val ink: Color, val muted: Color, val line: Color,
    val accent: Color, val accentSoft: Color, val danger: Color,
    val onAccent: Color, val dark: Boolean,
    val liquid: Color, val dockStroke: Color, val glass: Color
)

val PaperSkin = Skin(
    "paper", "暖纸手记", Color(0xFFFAF5EC), Color(0xFFF6EFE3), Color(0xFFF3ECDF),
    Color(0xFFFFFDF9), Color(0xFFE7DFD3), Color(0xFF2B211B), Color(0xFF8A7C72), Color(0xFFE7DFD3),
    Color(0xFFE85A12), Color(0xFFF6E7D8), Color(0xFFD64A37), Color.White, false,
    Color(0x11000000), Color(0xB3FFFFFF), Color(0xEBFFFDF8)
)
val ObsidianSkin = Skin(
    "obsidian", "墨夜鎏金", Color(0xFF0D0D0F), Color(0xFF191511), Color(0x14FFFFFF),
    Color(0x0FFFFFFF), Color(0x1AFFFFFF), Color(0xFFF4EFE5), Color(0xFFA69C8C), Color(0x1AFFFFFF),
    Color(0xFFE8B86A), Color(0x2EE8B86A), Color(0xFFE0574A), Color(0xFF1A140C), true,
    Color(0x1AFFFFFF), Color(0x1FFFFFFF), Color(0xE62A2621)
)
val ScrapbookSkin = Skin(
    "scrapbook", "水彩手账", Color(0xFFFBF4E6), Color(0xFFF5EBD8), Color(0xFFF5E7CF),
    Color(0xFFFFF8EC), Color(0xFFEADFC8), Color(0xFF3B3128), Color(0xFF8D7A66), Color(0xFFE5D8C0),
    Color(0xFFE46A4A), Color(0xFFFBE3D9), Color(0xFFD6553E), Color.White, false,
    Color(0x29E46A4A), Color(0x478D7A66), Color(0xF0FFFCF4)
)
val XSkin = Skin(
    "xstyle", "X 极简黑白", Color.White, Color.White, Color(0xFFF7F9FA),
    Color.White, Color(0xFFEFF3F4), Color(0xFF0F1419), Color(0xFF536471), Color(0xFFEFF3F4),
    Color(0xFF1D9BF0), Color(0xFFE8F5FE), Color(0xFFF4212E), Color.White, false,
    Color(0xFFE8F5FE), Color(0xFFEFF3F4), Color(0xF5FFFFFF)
)

fun skinById(id: String): Skin = when (id) {
    "obsidian" -> ObsidianSkin
    "scrapbook" -> ScrapbookSkin
    "xstyle" -> XSkin
    else -> PaperSkin
}

val LocalSkin = staticCompositionLocalOf { PaperSkin }

@Composable
fun useSkin(): Skin = LocalSkin.current

@Composable
fun SkinBackground(modifier: Modifier = Modifier, content: @Composable BoxScope.() -> Unit) {
    val skin = LocalSkin.current
    Box(modifier.fillMaxSize()) {
        Box(
            Modifier.matchParentSize().background(
                if (skin.id == "xstyle") Brush.verticalGradient(listOf(Color.White, Color.White))
                else Brush.verticalGradient(listOf(skin.bg, skin.bgBottom))
            )
        )
        if (skin.id == "obsidian") {
            Box(Modifier.matchParentSize().drawBehind {
                drawRect(Brush.radialGradient(
                    colors = listOf(Color(0x66C9852E), Color(0x26C9852E), Color.Transparent),
                    center = Offset(size.width * 0.86f, size.height * 0.07f),
                    radius = size.width * 0.72f
                ))
                drawRect(Brush.radialGradient(
                    colors = listOf(Color(0x527A4A1C), Color(0x1F7A4A1C), Color.Transparent),
                    center = Offset(size.width * 0.04f, size.height * 0.42f),
                    radius = size.width * 0.7f
                ))
                drawRect(Brush.radialGradient(
                    colors = listOf(Color(0x33E8B86A), Color(0x14E8B86A), Color.Transparent),
                    center = Offset(size.width * 0.9f, size.height * 0.82f),
                    radius = size.width * 0.65f
                ))
            })
        } else if (skin.id == "scrapbook") {
            Box(Modifier.matchParentSize().drawBehind {
                drawRect(Brush.radialGradient(
                    colors = listOf(Color(0x59FFD9C8), Color(0x1FFFD9C8), Color.Transparent),
                    center = Offset(size.width * 0.08f, size.height * 0.1f),
                    radius = size.width * 0.55f
                ))
                drawRect(Brush.radialGradient(
                    colors = listOf(Color(0x4DD9ECCF), Color(0x1AD9ECCF), Color.Transparent),
                    center = Offset(size.width * 0.94f, size.height * 0.6f),
                    radius = size.width * 0.6f
                ))
                val step = 18.dp.toPx()
                var y = step / 2
                while (y < size.height) {
                    var x = step / 2
                    while (x < size.width) {
                        drawCircle(Color(0x298D7A66), radius = 0.8.dp.toPx(), center = Offset(x, y))
                        x += step
                    }
                    y += step
                }
            })
        }
        content()
    }
}

fun Modifier.softCard(skin: Skin, radius: Dp = 18.dp): Modifier = this
    .background(skin.card, RoundedCornerShape(radius))
    .border(1.dp, skin.cardStroke, RoundedCornerShape(radius))

@Composable
fun PressBox(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    pressedScale: Float = 0.985f,
    content: @Composable BoxScope.() -> Unit
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed && enabled) pressedScale else 1f, tween(150), label = "press")
    Box(
        modifier
            .graphicsLayer { scaleX = scale; scaleY = scale }
            .clickable(interactionSource = interaction, indication = null, enabled = enabled, onClick = onClick),
        content = content
    )
}

@Composable
fun PrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    loading: Boolean = false,
    skin: Skin = LocalSkin.current
) {
    val bg = if (enabled) skin.accent else skin.muted.copy(alpha = 0.45f)
    PressBox(onClick = onClick, enabled = enabled && !loading, modifier = modifier) {
        Box(
            Modifier.fillMaxWidth().height(50.dp).background(bg, RoundedCornerShape(15.dp)),
            contentAlignment = Alignment.Center
        ) {
            if (loading) CircularProgressIndicator(Modifier.size(20.dp), color = skin.onAccent, strokeWidth = 2.dp)
            else Text(text, color = skin.onAccent, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
fun GhostButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, skin: Skin = LocalSkin.current) {
    PressBox(onClick = onClick, enabled = enabled, modifier = modifier) {
        Box(
            Modifier.fillMaxWidth().height(46.dp).background(skin.card, RoundedCornerShape(14.dp)).border(1.dp, skin.line, RoundedCornerShape(14.dp)),
            contentAlignment = Alignment.Center
        ) {
            Text(text, color = skin.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
fun ZField(
    label: String? = null,
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String = "",
    modifier: Modifier = Modifier,
    singleLine: Boolean = true,
    minHeight: Dp = 48.dp,
    keyboardNumber: Boolean = false
) {
    val skin = LocalSkin.current
    Column(modifier) {
        if (!label.isNullOrEmpty()) {
            Text(label, color = skin.muted, fontSize = 12.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(bottom = 6.dp))
        }
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = singleLine,
            textStyle = TextStyle(color = skin.ink, fontSize = 15.sp),
            cursorBrush = SolidColor(skin.accent),
            keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(
                keyboardType = if (keyboardNumber) androidx.compose.ui.text.input.KeyboardType.Number else androidx.compose.ui.text.input.KeyboardType.Text
            ),
            modifier = Modifier.fillMaxWidth(),
            decorationBox = { inner ->
                Box(
                    Modifier.fillMaxWidth().heightIn(min = minHeight)
                        .background(skin.card, RoundedCornerShape(14.dp))
                        .border(1.dp, skin.line, RoundedCornerShape(14.dp))
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    contentAlignment = if (singleLine) Alignment.CenterStart else Alignment.TopStart
                ) {
                    if (value.isEmpty() && placeholder.isNotEmpty()) {
                        Text(placeholder, color = skin.muted.copy(alpha = 0.75f), fontSize = 15.sp)
                    }
                    inner()
                }
            }
        )
    }
}

@Composable
fun ScreenHeader(
    title: String,
    onBack: (() -> Unit)? = null,
    actions: @Composable RowScope.() -> Unit = {}
) {
    val skin = LocalSkin.current
    Box(Modifier.fillMaxWidth().height(52.dp).padding(horizontal = 8.dp)) {
        if (onBack != null) {
            PressBox(onClick = onBack, modifier = Modifier.align(Alignment.CenterStart).size(40.dp), pressedScale = 0.9f) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "返回", tint = skin.ink, modifier = Modifier.size(22.dp))
                }
            }
        }
        Text(title, color = skin.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.align(Alignment.Center), maxLines = 1)
        Row(Modifier.align(Alignment.CenterEnd).padding(end = 6.dp), verticalAlignment = Alignment.CenterVertically, content = actions)
    }
}

@Composable
fun SectionTitle(title: String, detail: String? = null) {
    val skin = LocalSkin.current
    Row(verticalAlignment = Alignment.Bottom, modifier = Modifier.fillMaxWidth()) {
        Text(title, color = skin.ink, fontSize = 20.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
        if (!detail.isNullOrEmpty()) {
            Spacer(Modifier.width(8.dp))
            Text(detail, color = skin.muted, fontSize = 13.sp)
        }
    }
}

private var appCtx: Context? = null
fun initToast(ctx: Context) { appCtx = ctx.applicationContext }
fun toast(text: String) {
    appCtx?.let { Toast.makeText(it, text, Toast.LENGTH_SHORT).show() }
}

fun String.timeText(): String {
    val t = trim()
    if (t.isEmpty()) return ""
    return if (Regex("^\\d+(\\.\\d+)?$").matches(t)) "$t 分钟" else t
}

fun Double.dateText(): String {
    if (this <= 0.0) return ""
    val sdf = java.text.SimpleDateFormat("yyyy-MM-dd HH:mm", java.util.Locale.CHINA)
    val millis = if (this < 100000000000.0) (this * 1000).toLong() else this.toLong()
    return sdf.format(java.util.Date(millis))
}

fun nowMillis(): Double = System.currentTimeMillis().toDouble()
