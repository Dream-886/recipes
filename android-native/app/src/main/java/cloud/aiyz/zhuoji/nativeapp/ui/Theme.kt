package cloud.aiyz.zhuoji.nativeapp.ui

import android.content.Context
import android.widget.Toast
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
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties

data class Skin(
    val id: String, val name: String,
    val bg: Color, val bgBottom: Color, val deep: Color,
    val card: Color, val cardStroke: Color,
    val ink: Color, val muted: Color, val line: Color,
    val accent: Color, val accentSoft: Color, val danger: Color,
    val onAccent: Color, val dark: Boolean,
    val liquid: Color, val dockStroke: Color,
    val glassTop: Color, val glassMid: Color, val glassBottom: Color,
    val cardShadow: Color
)

val PaperSkin = Skin(
    "paper", "暖纸手记", Color(0xFFFAF5EC), Color(0xFFF6EFE3), Color(0xFFF3ECDF),
    Color(0xFFFFFDF9), Color(0xFFE7DFD3), Color(0xFF2B211B), Color(0xFF8A7C72), Color(0xFFE7DFD3),
    Color(0xFFE85A12), Color(0xFFF6E7D8), Color(0xFFD64A37), Color.White, false,
    Color(0x11000000), Color(0xB3FFFFFF),
    Color(0xF2FFFDF8), Color(0xE8FCF9F2), Color(0xEDF8F4EC),
    Color(0x0D000000)
)
val ObsidianSkin = Skin(
    "obsidian", "墨夜鎏金", Color(0xFF0D0D0F), Color(0xFF191511), Color(0x14FFFFFF),
    Color(0x0FFFFFFF), Color(0x1AFFFFFF), Color(0xFFF4EFE5), Color(0xFFA69C8C), Color(0x1AFFFFFF),
    Color(0xFFE8B86A), Color(0x2EE8B86A), Color(0xFFE0574A), Color(0xFF1A140C), true,
    Color(0x1AFFFFFF), Color(0x1FFFFFFF),
    Color(0xF22A2621), Color(0xEC181512), Color(0xEF100E0C),
    Color(0x8C000000)
)
val ScrapbookSkin = Skin(
    "scrapbook", "水彩手账", Color(0xFFFBF4E6), Color(0xFFF5EBD8), Color(0xFFF5E7CF),
    Color(0xFFFFF8EC), Color(0xFFEADFC8), Color(0xFF3B3128), Color(0xFF8D7A66), Color(0xFFE5D8C0),
    Color(0xFFE46A4A), Color(0xFFFBE3D9), Color(0xFFD6553E), Color.White, false,
    Color(0x29E46A4A), Color(0x478D7A66),
    Color(0xF5FFFCF4), Color(0xEEF9F0DF), Color(0xF1F4E9D4),
    Color(0x2E805A28)
)
val XSkin = Skin(
    "xstyle", "X 极简黑白", Color.White, Color.White, Color(0xFFF7F9FA),
    Color.White, Color(0xFFEFF3F4), Color(0xFF0F1419), Color(0xFF536471), Color(0xFFEFF3F4),
    Color(0xFF1D9BF0), Color(0xFFE8F5FE), Color(0xFFF4212E), Color.White, false,
    Color(0xFFE8F5FE), Color(0xFFEFF3F4),
    Color(0xFAFFFFFF), Color(0xF3FFFFFF), Color(0xF6FFFFFF),
    Color(0x0A000000)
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
                    colors = listOf(Color(0x99C9852E), Color(0x33C9852E), Color.Transparent),
                    center = Offset(size.width * 0.86f, 70.dp.toPx()),
                    radius = 260.dp.toPx()
                ))
                drawRect(Brush.radialGradient(
                    colors = listOf(Color(0x7A7A4A1C), Color(0x267A4A1C), Color.Transparent),
                    center = Offset(size.width * 0.04f, size.height * 0.4f),
                    radius = 250.dp.toPx()
                ))
                drawRect(Brush.radialGradient(
                    colors = listOf(Color(0x66E8B86A), Color(0x1FE8B86A), Color.Transparent),
                    center = Offset(size.width * 0.9f, size.height * 0.78f),
                    radius = 240.dp.toPx()
                ))
            })
        } else if (skin.id == "scrapbook") {
            Box(Modifier.matchParentSize().drawBehind {
                drawRect(Brush.radialGradient(
                    colors = listOf(Color(0x66FFD9C8), Color(0x26FFD9C8), Color.Transparent),
                    center = Offset(size.width * 0.1f, 90.dp.toPx()),
                    radius = 220.dp.toPx()
                ))
                drawRect(Brush.radialGradient(
                    colors = listOf(Color(0x61D9ECCF), Color(0x2BD9ECCF), Color.Transparent),
                    center = Offset(size.width * 0.9f, size.height * 0.55f),
                    radius = 240.dp.toPx()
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

/// 与 iOS 一致的卡片：卡片底 + 1px 描边，可选投影。
fun Modifier.softCard(skin: Skin, radius: Dp = 18.dp, shadow: Boolean = false): Modifier {
    var base = this
    if (shadow) {
        base = base.shadow(
            elevation = if (skin.dark) 10.dp else 7.dp,
            shape = RoundedCornerShape(radius),
            ambientColor = skin.cardShadow,
            spotColor = skin.cardShadow
        )
    }
    return base
        .background(skin.card, RoundedCornerShape(radius))
        .border(1.dp, skin.cardStroke, RoundedCornerShape(radius))
}

/// 与 iOS 一致的卡片描边（部分卡片描边用 line 而不是 cardStroke）。
fun Modifier.lineCard(skin: Skin, radius: Dp = 18.dp, shadow: Boolean = false): Modifier {
    var base = this
    if (shadow) {
        base = base.shadow(
            elevation = if (skin.dark) 10.dp else 7.dp,
            shape = RoundedCornerShape(radius),
            ambientColor = skin.cardShadow,
            spotColor = skin.cardShadow
        )
    }
    return base
        .background(skin.card, RoundedCornerShape(radius))
        .border(1.dp, skin.line, RoundedCornerShape(radius))
}

/// 与 iOS GlassMaterial 一致的液态玻璃：可读性优先的渐变玻璃底。
@Composable
fun Modifier.glassBackground(skin: Skin, shape: androidx.compose.ui.graphics.Shape): Modifier {
    return this.background(
        Brush.verticalGradient(listOf(skin.glassTop, skin.glassMid, skin.glassBottom)),
        shape
    )
}

/// 虚线描边卡片（编辑器添加照片/食材/步骤按钮）。
fun Modifier.dashedCard(skin: Skin, radius: Dp = 12.dp): Modifier = this
    .background(skin.card, RoundedCornerShape(radius))
    .drawBehind {
        drawRoundRect(
            color = skin.line,
            cornerRadius = CornerRadius(radius.toPx(), radius.toPx()),
            style = Stroke(
                width = 1.dp.toPx(),
                pathEffect = PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 3.dp.toPx()))
            )
        )
    }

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
    val scale by animateFloatAsState(if (pressed && enabled) pressedScale else 1f, tween(160), label = "press")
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
    height: Dp = 50.dp,
    radius: Dp = 15.dp,
    fontSize: Int = 16,
    skin: Skin = LocalSkin.current
) {
    val bg = if (enabled && !loading) skin.accent else skin.muted.copy(alpha = 0.45f)
    PressBox(onClick = onClick, enabled = enabled && !loading, modifier = modifier) {
        Box(
            Modifier.fillMaxWidth().height(height).background(bg, RoundedCornerShape(radius)),
            contentAlignment = Alignment.Center
        ) {
            if (loading) CircularProgressIndicator(Modifier.size(20.dp), color = skin.onAccent, strokeWidth = 2.dp)
            else Text(text, color = skin.onAccent, fontSize = fontSize.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
fun GhostButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    height: Dp = 46.dp,
    radius: Dp = 14.dp,
    fontSize: Int = 14,
    skin: Skin = LocalSkin.current
) {
    PressBox(onClick = onClick, enabled = enabled, modifier = modifier) {
        Box(
            Modifier.fillMaxWidth().height(height)
                .background(skin.card, RoundedCornerShape(radius))
                .border(1.dp, skin.line, RoundedCornerShape(radius)),
            contentAlignment = Alignment.Center
        ) {
            Text(text, color = skin.ink, fontSize = fontSize.sp, fontWeight = FontWeight.SemiBold)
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
    keyboardNumber: Boolean = false,
    keyboardType: KeyboardType? = null,
    trailing: (@Composable () -> Unit)? = null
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
            textStyle = TextStyle(color = skin.ink, fontSize = 16.sp),
            cursorBrush = SolidColor(skin.accent),
            keyboardOptions = KeyboardOptions(
                keyboardType = keyboardType ?: if (keyboardNumber) KeyboardType.Number else KeyboardType.Text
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
                        Text(placeholder, color = skin.muted.copy(alpha = 0.7f), fontSize = 16.sp)
                    }
                    inner()
                    if (trailing != null) {
                        Box(Modifier.align(Alignment.CenterEnd)) { trailing() }
                    }
                }
            }
        )
    }
}

/// iOS 风格的导航栏：左边 chevron.left + 上一页标题（主题强调色），中间 17 号半粗标题，右边操作。
@Composable
fun ScreenHeader(
    title: String,
    onBack: (() -> Unit)? = null,
    backLabel: String = "",
    actions: @Composable RowScope.() -> Unit = {}
) {
    val skin = LocalSkin.current
    Box(Modifier.fillMaxWidth().height(44.dp).padding(horizontal = 8.dp)) {
        if (onBack != null) {
            PressBox(onClick = onBack, modifier = Modifier.align(Alignment.CenterStart).height(44.dp), pressedScale = 0.94f) {
                Row(
                    Modifier.fillMaxHeight().padding(start = 4.dp, end = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(2.dp)
                ) {
                    SfIcon("chevron.left", tint = skin.accent, size = 19.dp, strokeWidth = 2.2f)
                    if (backLabel.isNotEmpty()) {
                        Text(backLabel, color = skin.accent, fontSize = 17.sp, maxLines = 1)
                    }
                }
            }
        }
        Text(
            title, color = skin.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold,
            modifier = Modifier.align(Alignment.Center).padding(horizontal = 86.dp),
            maxLines = 1, overflow = TextOverflow.Ellipsis
        )
        Row(Modifier.align(Alignment.CenterEnd).padding(end = 8.dp), verticalAlignment = Alignment.CenterVertically, content = actions)
    }
}

@Composable
fun SectionTitle(title: String, detail: String? = null) {
    val skin = LocalSkin.current
    Row(verticalAlignment = Alignment.Bottom, modifier = Modifier.fillMaxWidth()) {
        Text(title, color = skin.ink, fontSize = 21.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
        if (!detail.isNullOrEmpty()) {
            Spacer(Modifier.width(8.dp))
            Text(detail, color = skin.muted, fontSize = 13.sp)
        }
    }
}

/// iOS 底部弹层样式（公告 / 活动 / 确认类）：背后遮罩，底部圆角卡片，内容用皮肤背景。
@Composable
fun ZhuSheet(
    onDismiss: () -> Unit,
    dismissible: Boolean = true,
    content: @Composable ColumnScope.() -> Unit
) {
    Dialog(
        onDismissRequest = { if (dismissible) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.BottomCenter) {
            Box(
                Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.35f))
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        enabled = dismissible,
                        onClick = onDismiss
                    )
            )
            Box(
                Modifier.fillMaxWidth().heightIn(min = 320.dp, max = 620.dp)
                    .clip(RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp))
            ) {
                SkinBackground {
                    Column(
                        Modifier.fillMaxWidth().padding(24.dp),
                        content = content
                    )
                }
            }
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
