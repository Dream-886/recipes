package cloud.aiyz.zhuoji.nativeapp.ui

import android.provider.Settings
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationVector1D
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cloud.aiyz.zhuoji.nativeapp.R
import kotlinx.coroutines.delay
import kotlin.math.max

/**
 * 启动页（原生双端对齐）：
 * 暖纸手记（默认）→「一餐一味 / 尽在灼记」+「手记本味 · 好好吃饭」
 * 墨夜鎏金 →「灶火不熄 / 手记常新」+「今日下厨 · 记一笔」
 */
@Composable
fun SplashPoster(modifier: Modifier = Modifier) {
    val skin = LocalSkin.current
    val dark = skin.id == "obsidian"
    val ink = if (dark) Color(0xFFF4EFE5) else Color(0xFF2B211B)
    val accent = if (dark) Color(0xFFE8B86A) else Color(0xFFE85A12)
    val subline = if (dark) Color(0xFF8F8474) else Color(0xFF9A8A7B)
    val pillStart = if (dark) Color(0xFFEBC27A) else Color(0xFFF49A66)
    val pillEnd = if (dark) Color(0xFFC18A3A) else Color(0xFFE85A12)
    val pillFg = if (dark) Color(0xFF20150A) else Color.White
    val pillText = if (dark) "今日下厨" else "手记本味"
    val accentText = if (dark) "记一笔" else "好好吃饭"
    val rightColumn = if (dark) "灶火不熄" else "一餐一味"
    val leftColumn = if (dark) "手记常新" else "尽在灼记"

    val context = LocalContext.current
    val reduce = remember {
        Settings.Global.getFloat(
            context.contentResolver,
            Settings.Global.ANIMATOR_DURATION_SCALE,
            1f
        ) == 0f
    }
    val col1 = rememberEnter(20, 800, reduce)
    val col2 = rememberEnter(140, 800, reduce)
    val meta = rememberEnter(420, 650, reduce)
    val line = rememberEnter(550, 650, reduce)
    val brand = rememberEnter(580, 650, reduce)

    BoxWithConstraints(modifier.fillMaxSize()) {
        val h = maxHeight

        // 背景：暖纸桃色光 / 墨夜鎏金暖光 + 横向细线
        Box(
            Modifier
                .fillMaxSize()
                .drawBehind {
                    if (dark) {
                        drawRect(
                            brush = Brush.radialGradient(
                                0f to Color(0xFF2B1C11),
                                0.45f to Color(0xFF17120F),
                                1f to Color(0xFF0C0B0B),
                                center = Offset(size.width * 0.22f, size.height),
                                radius = size.width * 1.6f
                            )
                        )
                    } else {
                        drawRect(
                            brush = Brush.radialGradient(
                                0f to Color(0xFFFFE4D5),
                                0.40f to Color(0xFFFDF4E8),
                                1f to Color(0xFFFAF2E2),
                                center = Offset(size.width * 0.82f, size.height * 0.14f),
                                radius = size.width * 1.35f
                            )
                        )
                    }
                    val sx = size.width / 390f
                    val sy = size.height / 844f
                    val lineColor = if (dark) Color(0xFFE8B86A) else Color(0xFFE85A12)
                    val baseAlpha = if (dark) 0.12f * 0.9f else 0.11f
                    var y = 56
                    while (y < 660) {
                        val op = when {
                            y < 260 -> 0.95f
                            y < 470 -> 0.55f
                            else -> 0.28f
                        }
                        val x1 = when {
                            y < 160 -> 40f
                            y < 300 -> 10f
                            y < 470 -> 150f
                            else -> 215f
                        }
                        drawLine(
                            color = lineColor.copy(alpha = baseAlpha * op),
                            start = Offset(x1 * sx, y * sy),
                            end = Offset(size.width, y * sy),
                            strokeWidth = max(1f, sx)
                        )
                        y += 8
                    }
                }
        )

        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(top = h * 0.1825f),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(15.dp),
                verticalAlignment = Alignment.Top
            ) {
                VerticalSplashWord(
                    text = leftColumn,
                    color = ink,
                    modifier = Modifier
                        .padding(top = 47.dp)
                        .graphicsLayer {
                            alpha = col2.value
                            translationY = (1f - col2.value) * 14.dp.toPx()
                        }
                )
                VerticalSplashWord(
                    text = rightColumn,
                    color = ink,
                    modifier = Modifier.graphicsLayer {
                        alpha = col1.value
                        translationY = (1f - col1.value) * 14.dp.toPx()
                    }
                )
            }
            Spacer(Modifier.height(34.dp))
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.graphicsLayer {
                    alpha = meta.value
                    translationY = (1f - meta.value) * 10.dp.toPx()
                }
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(
                        modifier = Modifier
                            .height(36.dp)
                            .shadow(
                                8.dp,
                                RoundedCornerShape(50),
                                clip = false,
                                ambientColor = accent.copy(alpha = 0.30f),
                                spotColor = accent.copy(alpha = 0.30f)
                            )
                            .clip(RoundedCornerShape(50))
                            .background(
                                Brush.linearGradient(
                                    colors = listOf(pillStart, pillEnd),
                                    start = Offset(0f, 0f),
                                    end = Offset(160f, 40f)
                                )
                            )
                            .padding(start = 10.dp, end = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        SplashPillIcon(
                            flame = dark,
                            tint = pillFg,
                            modifier = Modifier.size(16.dp)
                        )
                        Text(
                            text = pillText,
                            color = pillFg,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 0.2.sp
                        )
                    }
                    Text(
                        text = accentText,
                        color = accent,
                        fontSize = 18.sp,
                        fontWeight = FontWeight.ExtraBold,
                        letterSpacing = 0.2.sp
                    )
                }
                Spacer(Modifier.height(4.dp))
                Canvas(Modifier.width(180.dp).height(24.dp)) {
                    val full = splashUnderlinePath(size)
                    val progress = line.value
                    if (progress > 0f) {
                        val drawPath = if (progress >= 0.999f) {
                            full
                        } else {
                            val measure = PathMeasure()
                            measure.setPath(full, false)
                            Path().also { segment ->
                                measure.getSegment(0f, measure.length * progress, segment, true)
                            }
                        }
                        drawPath(
                            path = drawPath,
                            color = accent,
                            style = Stroke(
                                width = 2.5.dp.toPx(),
                                cap = StrokeCap.Round,
                                join = StrokeJoin.Round
                            )
                        )
                    }
                }
            }
        }

        // 底部品牌：图标 + 灼记 + 副标
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = h * 0.0877f)
                .graphicsLayer {
                    alpha = brand.value
                    translationY = (1f - brand.value) * 10.dp.toPx()
                },
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(9.dp)
            ) {
                Box(
                    Modifier
                        .size(42.dp)
                        .shadow(9.dp, RoundedCornerShape(10.dp), clip = false)
                        .clip(RoundedCornerShape(10.dp))
                        .background(Color(0xFF111111))
                ) {
                    Image(
                        painter = painterResource(id = R.mipmap.ic_launcher),
                        contentDescription = "灼记",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                    if (dark) {
                        Box(
                            Modifier
                                .fillMaxSize()
                                .border(1.dp, Color.White.copy(alpha = 0.18f), RoundedCornerShape(10.dp))
                        )
                    }
                }
                Text(
                    text = "灼记",
                    color = ink,
                    fontSize = 23.sp,
                    fontWeight = FontWeight.ExtraBold,
                    fontFamily = FontFamily.Serif,
                    letterSpacing = 1.1.sp
                )
            }
            Spacer(Modifier.height(11.dp))
            Text(
                text = "手记本味 · 灶火与家常",
                color = subline,
                fontSize = 10.5.sp,
                fontWeight = FontWeight.Medium,
                letterSpacing = 1.7.sp
            )
        }
    }
}

@Composable
private fun VerticalSplashWord(text: String, color: Color, modifier: Modifier = Modifier) {
    Column(modifier = modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        text.forEach { ch ->
            Text(
                text = ch.toString(),
                style = TextStyle(
                    color = color,
                    fontSize = 46.sp,
                    lineHeight = 51.sp,
                    fontFamily = FontFamily.Serif,
                    fontWeight = FontWeight.ExtraBold,
                    platformStyle = PlatformTextStyle(includeFontPadding = false)
                )
            )
        }
    }
}

@Composable
private fun rememberEnter(delayMs: Int, durationMs: Int, reduce: Boolean): Animatable<Float, AnimationVector1D> {
    val anim = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        if (reduce) {
            anim.snapTo(1f)
        } else {
            if (delayMs > 0) delay(delayMs.toLong())
            anim.animateTo(
                1f,
                animationSpec = tween(
                    durationMillis = durationMs,
                    easing = CubicBezierEasing(0.2f, 0.7f, 0.2f, 1f)
                )
            )
        }
    }
    return anim
}

private fun splashUnderlinePath(size: Size): Path {
    val sx = size.width / 180f
    val sy = size.height / 24f
    return Path().apply {
        moveTo(5f * sx, 14f * sy)
        cubicTo(38f * sx, 8f * sy, 68f * sx, 6f * sy, 98f * sx, 11f * sy)
        cubicTo(112f * sx, 13f * sy, 122f * sx, 18f * sy, 111f * sx, 19f * sy)
        cubicTo(96f * sx, 21f * sy, 80f * sx, 16f * sy, 62f * sx, 14f * sy)
        cubicTo(98f * sx, 13f * sy, 138f * sx, 11f * sy, 175f * sx, 8f * sy)
    }
}

@Composable
private fun SplashPillIcon(flame: Boolean, tint: Color, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val s = size.minDimension / 24f
        val stroke = Stroke(width = 1.9f * s, cap = StrokeCap.Round, join = StrokeJoin.Round)
        if (flame) {
            val p = Path().apply {
                moveTo(12f * s, 3f * s)
                cubicTo(13f * s, 7f * s, 16f * s, 8.5f * s, 16f * s, 12f * s)
                cubicTo(16f * s, 14.4f * s, 14.4f * s, 16f * s, 12f * s, 16f * s)
                cubicTo(9.6f * s, 16f * s, 8f * s, 14.4f * s, 8f * s, 12f * s)
                cubicTo(8f * s, 10.5f * s, 8.5f * s, 9.5f * s, 9.5f * s, 8.5f * s)
                cubicTo(10f * s, 10f * s, 11f * s, 10.5f * s, 12f * s, 11f * s)
                cubicTo(12.5f * s, 8f * s, 11.5f * s, 5.5f * s, 12f * s, 3f * s)
                close()
            }
            drawPath(p, tint, style = stroke)
        } else {
            val p = Path().apply {
                moveTo(4f * s, 5.5f * s)
                cubicTo(4f * s, 4.1f * s, 5.1f * s, 3f * s, 6.5f * s, 3f * s)
                lineTo(20f * s, 3f * s)
                lineTo(20f * s, 18f * s)
                lineTo(6.5f * s, 18f * s)
                cubicTo(5.1f * s, 18f * s, 4f * s, 19.1f * s, 4f * s, 20.5f * s)
                close()
            }
            drawPath(p, tint, style = stroke)
            drawLine(tint, Offset(4f * s, 20.5f * s), Offset(20f * s, 20.5f * s), strokeWidth = 1.9f * s, cap = StrokeCap.Round)
            drawLine(tint, Offset(20f * s, 18f * s), Offset(20f * s, 21f * s), strokeWidth = 1.9f * s, cap = StrokeCap.Round)
        }
    }
}
