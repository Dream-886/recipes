package cloud.aiyz.zhuoji.nativeapp.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/// 与 iOS 原生端同一套造型的线性图标（按 SF Symbols 的 24 网格重画），
/// 全站统一用 SfIcon，不再用 Material 的实心图标。
@Composable
fun SfIcon(
    name: String,
    tint: Color,
    modifier: Modifier = Modifier,
    size: Dp = 20.dp,
    strokeWidth: Float = 1.8f,
    filled: Boolean = false,
    cutout: Color = Color.Transparent
) {
    Canvas(modifier.size(size)) {
        val s = this.size.minDimension / 24f
        val sw = strokeWidth * s
        val st = Stroke(width = sw, cap = StrokeCap.Round, join = StrokeJoin.Round)
        val c = Offset(12 * s, 12 * s)

        fun pt(x: Float, y: Float) = Offset(x * s, y * s)
        fun line(x1: Float, y1: Float, x2: Float, y2: Float) {
            drawLine(tint, pt(x1, y1), pt(x2, y2), strokeWidth = sw, cap = StrokeCap.Round)
        }
        fun path(fill: Boolean = false, p: Path.() -> Unit) {
            val pa = Path().apply(p)
            drawPath(pa, tint, style = if (fill) Fill else st)
        }
        fun circle(cx: Float, cy: Float, r: Float, fill: Boolean = false) {
            if (fill) drawCircle(tint, r * s, pt(cx, cy))
            else drawCircle(tint, r * s, pt(cx, cy), style = st)
        }
        fun roundRect(l: Float, t: Float, r: Float, b: Float, rad: Float, fill: Boolean = false) {
            val radius = CornerRadius(rad * s, rad * s)
            if (fill) drawRoundRect(tint, pt(l, t), Size((r - l) * s, (b - t) * s), radius)
            else drawRoundRect(tint, pt(l, t), Size((r - l) * s, (b - t) * s), radius, style = st)
        }
        fun arc(cx: Float, cy: Float, r: Float, start: Float, sweep: Float, fill: Boolean = false) {
            drawArc(
                tint,
                startAngle = start,
                sweepAngle = sweep,
                useCenter = false,
                topLeft = pt(cx - r, cy - r),
                size = Size(r * 2 * s, r * 2 * s),
                style = if (fill) Fill else st
            )
        }

        when (name) {
            "chevron.right" -> path { moveTo(9 * s, 5 * s); lineTo(15 * s, 12 * s); lineTo(9 * s, 19 * s) }
            "chevron.left" -> path { moveTo(15 * s, 5 * s); lineTo(9 * s, 12 * s); lineTo(15 * s, 19 * s) }
            "chevron.up" -> path { moveTo(5 * s, 15 * s); lineTo(12 * s, 8 * s); lineTo(19 * s, 15 * s) }
            "chevron.down" -> path { moveTo(5 * s, 9 * s); lineTo(12 * s, 16 * s); lineTo(19 * s, 9 * s) }
            "checkmark" -> path { moveTo(5 * s, 12.6f * s); lineTo(10 * s, 17.4f * s); lineTo(19 * s, 6.8f * s) }
            "xmark" -> { line(6.5f, 6.5f, 17.5f, 17.5f); line(17.5f, 6.5f, 6.5f, 17.5f) }
            "xmark.circle.fill" -> {
                circle(12f, 12f, 10.2f, fill = true)
                val hole = if (cutout == Color.Transparent) Color.White else cutout
                drawLine(hole, pt(8.4f, 8.4f), pt(15.6f, 15.6f), strokeWidth = sw * 0.95f, cap = StrokeCap.Round)
                drawLine(hole, pt(15.6f, 8.4f), pt(8.4f, 15.6f), strokeWidth = sw * 0.95f, cap = StrokeCap.Round)
            }
            "plus" -> { line(12f, 5f, 12f, 19f); line(5f, 12f, 19f, 12f) }
            "plus.circle" -> { circle(12f, 12f, 9f); line(12f, 8f, 12f, 16f); line(8f, 12f, 16f, 12f) }
            "minus.circle" -> { circle(12f, 12f, 9f); line(8f, 12f, 16f, 12f) }
            "magnifyingglass" -> {
                circle(10.6f, 10.6f, 6.4f)
                line(15.4f, 15.4f, 20f, 20f)
            }
            "books.vertical.fill" -> {
                val radius = CornerRadius(1.3f * s, 1.3f * s)
                drawRoundRect(tint, pt(3f, 5.5f), Size(4.6f * s, 15f * s), radius)
                drawRoundRect(tint, pt(9f, 3.5f), Size(4.8f * s, 17f * s), radius)
                drawRoundRect(tint, pt(15.2f, 4.6f), Size(4.6f * s, 15.8f * s), radius)
            }
            "square.grid.2x2.fill" -> {
                val radius = CornerRadius(1.8f * s, 1.8f * s)
                drawRoundRect(tint, pt(3f, 3f), Size(7.6f * s, 7.6f * s), radius)
                drawRoundRect(tint, pt(13.4f, 3f), Size(7.6f * s, 7.6f * s), radius)
                drawRoundRect(tint, pt(3f, 13.4f), Size(7.6f * s, 7.6f * s), radius)
                drawRoundRect(tint, pt(13.4f, 13.4f), Size(7.6f * s, 7.6f * s), radius)
            }
            "camera" -> {
                // 机身（带镜头镂空）+ 顶部取景凸起
                val body = Path().apply {
                    fillType = PathFillType.EvenOdd
                    addRoundRect(RoundRect(Rect(2.6f * s, 7.2f * s, 21.4f * s, 19.8f * s), CornerRadius(3.2f * s, 3.2f * s)))
                    addOval(Rect(8.9f * s, 10.6f * s, 15.1f * s, 16.8f * s))
                }
                drawPath(body, tint, style = Fill)
                path(fill = true) {
                    moveTo(8.2f * s, 7.2f * s)
                    lineTo(9.6f * s, 4.7f * s)
                    lineTo(14.4f * s, 4.7f * s)
                    lineTo(15.8f * s, 7.2f * s)
                    close()
                }
                drawCircle(tint, 2.9f * s, pt(12f, 13.7f), style = Stroke(width = 1.7f * s))
            }
            "photo" -> {
                roundRect(3.2f, 4.4f, 20.8f, 19.6f, 3.2f)
                circle(8.4f, 9.4f, 1.4f, fill = true)
                path { moveTo(4.4f * s, 17.2f * s); lineTo(9.2f * s, 12f * s); lineTo(12.8f * s, 15.4f * s); lineTo(15.4f * s, 12.8f * s); lineTo(19.6f * s, 17.2f * s) }
            }
            "photo.on.rectangle" -> {
                roundRect(7f, 3f, 21f, 15.2f, 2.6f)
                roundRect(2.4f, 7.8f, 15.6f, 20.8f, 2.6f)
            }
            "photo.on.rectangle.outline" -> {
                roundRect(7f, 3f, 21f, 15.2f, 2.6f)
                roundRect(2.4f, 7.8f, 15.6f, 20.8f, 2.6f)
            }
            "square.and.arrow.up" -> {
                path {
                    moveTo(8.4f * s, 7.2f * s)
                    lineTo(6f * s, 7.2f * s)
                    arcTo(Rect(3.4f * s, 7.2f * s, 8.6f * s, 12.4f * s), 180f, 90f, false)
                    lineTo(3.4f * s, 17.4f * s)
                    arcTo(Rect(3.4f * s, 15.4f * s, 5.4f * s, 19.6f * s), 180f, -90f, false)
                    lineTo(18.6f * s, 19.6f * s)
                    arcTo(Rect(16.6f * s, 15.4f * s, 20.6f * s, 19.6f * s), 90f, -90f, false)
                    lineTo(20.6f * s, 12.4f * s)
                    arcTo(Rect(15.4f * s, 7.2f * s, 20.6f * s, 12.4f * s), 0f, 90f, false)
                    lineTo(15.6f * s, 7.2f * s)
                }
                line(12f, 15.4f, 12f, 3f)
                path { moveTo(8.4f * s, 6.6f * s); lineTo(12f * s, 3f); lineTo(15.6f * s, 6.6f * s) }
            }
            "square.and.pencil" -> {
                path {
                    moveTo(12.4f * s, 5f * s)
                    lineTo(6.6f * s, 5f * s)
                    arcTo(Rect(3.6f * s, 5f * s, 8.6f * s, 10f * s), 180f, 90f, false)
                    lineTo(3.6f * s, 17f * s)
                    arcTo(Rect(3.6f * s, 15f * s, 5.6f * s, 19f * s), 180f, -90f, false)
                    lineTo(12.6f * s, 19f * s)
                    arcTo(Rect(10.6f * s, 15f * s, 14.6f * s, 19f * s), 90f, -90f, false)
                    lineTo(14.6f * s, 15.4f * s)
                }
                line(13.4f, 16.2f, 20.4f, 9.2f)
                path { moveTo(17.4f * s, 6f * s); lineTo(20.4f * s, 9f * s) }
            }
            "doc.text" -> {
                path {
                    moveTo(6f * s, 3.4f * s)
                    lineTo(14f * s, 3.4f * s)
                    lineTo(19.4f * s, 8.8f * s)
                    lineTo(19.4f * s, 20.6f * s)
                    lineTo(6f * s, 20.6f * s)
                    close()
                }
                path { moveTo(14f * s, 3.4f * s); lineTo(14f * s, 8.8f * s); lineTo(19.4f * s, 8.8f * s) }
                line(9f, 12.2f, 16.4f, 12.2f)
                line(9f, 15.8f, 16.4f, 15.8f)
            }
            "sparkles" -> {
                path(fill = true) {
                    moveTo(10f * s, 2.6f * s)
                    lineTo(11.9f * s, 8.2f * s)
                    lineTo(17.5f * s, 10f * s)
                    lineTo(11.9f * s, 11.8f * s)
                    lineTo(10f * s, 17.4f * s)
                    lineTo(8.1f * s, 11.8f * s)
                    lineTo(2.5f * s, 10f * s)
                    lineTo(8.1f * s, 8.2f * s)
                    close()
                }
                path(fill = true) {
                    moveTo(17.6f * s, 13.4f * s)
                    lineTo(18.7f * s, 16.4f * s)
                    lineTo(21.7f * s, 17.5f * s)
                    lineTo(18.7f * s, 18.6f * s)
                    lineTo(17.6f * s, 21.6f * s)
                    lineTo(16.5f * s, 18.6f * s)
                    lineTo(13.5f * s, 17.5f * s)
                    lineTo(16.5f * s, 16.4f * s)
                    close()
                }
            }
            "list.number" -> {
                line(9f, 6f, 20f, 6f)
                line(9f, 12f, 20f, 12f)
                line(9f, 18f, 20f, 18f)
                // 序号 1/2/3（简化笔画）
                line(4f, 3.8f, 4f, 8f)
                path { moveTo(3.2f * s, 7f * s); lineTo(4f * s, 8f * s) }
                path { moveTo(2.8f * s, 10.6f * s); lineTo(4.2f * s, 10.6f * s); lineTo(2.8f * s, 13.4f * s); lineTo(4.3f * s, 13.4f * s) }
                path { moveTo(2.8f * s, 16.2f * s); lineTo(4.2f * s, 16.2f * s); lineTo(4.2f * s, 19.8f * s); lineTo(2.8f * s, 19.8f * s); moveTo(2.8f * s, 18f * s); lineTo(4.2f * s, 18f * s) }
            }
            "clock" -> {
                circle(12f, 12f, 8.8f)
                path { moveTo(12f * s, 7f * s); lineTo(12f * s, 12f * s); lineTo(15.4f * s, 14f * s) }
            }
            "timer" -> {
                circle(12f, 13.6f, 7.6f)
                line(12f, 13.6f, 12f, 9.2f)
                line(9.6f, 3.6f, 14.4f, 3.6f)
                line(12f, 3.6f, 12f, 5.6f)
                line(17.2f, 6.8f, 18.6f, 5.4f)
            }
            "person.2" -> {
                circle(8.6f, 7.4f, 3.1f)
                path {
                    moveTo(2.6f * s, 19.2f * s)
                    arcTo(Rect(2.6f * s, 11.6f * s, 14.6f * s, 25f * s), 180f, 180f, false)
                }
                circle(16.4f, 8.6f, 2.7f)
                path {
                    moveTo(15.4f * s, 13.8f * s)
                    arcTo(Rect(15.2f * s, 12.4f * s, 21.8f * s, 19f * s), 270f, 110f, false)
                }
                line(16.4f, 15.2f, 16.4f, 19.4f)
            }
            "person.crop.circle" -> {
                circle(12f, 12f, 9.2f)
                circle(12f, 9.4f, 2.9f)
                path {
                    moveTo(6.4f * s, 18.6f * s)
                    arcTo(Rect(6.4f * s, 13.2f * s, 17.6f * s, 23.4f * s), 180f, 180f, false)
                }
            }
            "person.crop.circle.badge.xmark" -> {
                circle(11f, 11.4f, 8.4f)
                circle(11f, 9f, 2.6f)
                path { moveTo(6.2f * s, 17f * s); arcTo(Rect(6.2f * s, 12.6f * s, 15.8f * s, 22f * s), 180f, 180f, false) }
                circle(18.4f, 18.2f, 4.2f, fill = true)
                drawLine(Color.White, pt(16.6f, 16.4f), pt(20.2f, 20f), strokeWidth = 1.5f * s, cap = StrokeCap.Round)
                drawLine(Color.White, pt(20.2f, 16.4f), pt(16.6f, 20f), strokeWidth = 1.5f * s, cap = StrokeCap.Round)
            }
            "bell" -> {
                path {
                    moveTo(5.6f * s, 17f * s)
                    lineTo(6.4f * s, 15.6f * s)
                    lineTo(6.4f * s, 10.6f * s)
                    arcTo(Rect(6.4f * s, 4.4f * s, 17.6f * s, 15.6f * s), 180f, 180f, false)
                    lineTo(17.6f * s, 15.6f * s)
                    lineTo(18.4f * s, 17f * s)
                    close()
                }
                path { moveTo(10f * s, 19.4f * s); arcTo(Rect(10f * s, 17f * s, 14f * s, 21.4f * s), 0f, 180f, false) }
                line(12f, 2.6f, 12f, 4.4f)
            }
            "gearshape" -> {
                circle(12f, 12f, 3.2f)
                for (i in 0 until 8) {
                    val angle = i * PI / 4.0
                    val x1 = 12f + (6.2f * cos(angle)).toFloat()
                    val y1 = 12f + (6.2f * sin(angle)).toFloat()
                    val x2 = 12f + (9.2f * cos(angle)).toFloat()
                    val y2 = 12f + (9.2f * sin(angle)).toFloat()
                    drawLine(tint, pt(x1, y1), pt(x2, y2), strokeWidth = 2.4f * s, cap = StrokeCap.Round)
                }
                circle(12f, 12f, 6.2f)
            }
            "gearshape.2" -> {
                circle(9f, 10f, 4.8f)
                circle(9f, 10f, 1.6f)
                for (i in 0 until 6) {
                    val angle = i * PI / 3.0
                    val x1 = 9f + (5.4f * cos(angle)).toFloat()
                    val y1 = 10f + (5.4f * sin(angle)).toFloat()
                    val x2 = 9f + (7f * cos(angle)).toFloat()
                    val y2 = 10f + (7f * sin(angle)).toFloat()
                    drawLine(tint, pt(x1, y1), pt(x2, y2), strokeWidth = 2f * s, cap = StrokeCap.Round)
                }
                circle(17.2f, 16.4f, 3.4f)
                circle(17.2f, 16.4f, 1.1f)
                for (i in 0 until 5) {
                    val angle = i * 2 * PI / 5.0
                    val x1 = 17.2f + (3.8f * cos(angle)).toFloat()
                    val y1 = 16.4f + (3.8f * sin(angle)).toFloat()
                    val x2 = 17.2f + (4.9f * cos(angle)).toFloat()
                    val y2 = 16.4f + (4.9f * sin(angle)).toFloat()
                    drawLine(tint, pt(x1, y1), pt(x2, y2), strokeWidth = 1.8f * s, cap = StrokeCap.Round)
                }
            }
            "paintpalette" -> {
                path {
                    moveTo(12f * s, 3.4f * s)
                    arcTo(Rect(2.6f * s, 3.4f * s, 21.4f * s, 20.6f * s), 190f, 300f, false)
                    lineTo(14.6f * s, 12.2f * s)
                    lineTo(12.4f * s, 12.2f * s)
                }
                circle(8f, 9f, 1.4f, fill = true)
                circle(13f, 7.2f, 1.4f, fill = true)
                circle(17.4f, 10.2f, 1.4f, fill = true)
                circle(15.8f, 15.2f, 1.4f, fill = true)
            }
            "info.circle" -> {
                circle(12f, 12f, 9f)
                line(12f, 11f, 12f, 16.4f)
                circle(12f, 7.8f, 1.0f, fill = true)
            }
            "rectangle.portrait.and.arrow.right" -> {
                roundRect(4f, 3f, 14.6f, 21f, 2.6f)
                line(10.4f, 12f, 20.6f, 12f)
                path { moveTo(17f * s, 8.4f * s); lineTo(20.6f * s, 12f * s); lineTo(17f * s, 15.6f * s) }
            }
            "ellipsis.circle" -> {
                circle(12f, 12f, 9f)
                circle(7.8f, 12f, 1.25f, fill = true)
                circle(12f, 12f, 1.25f, fill = true)
                circle(16.2f, 12f, 1.25f, fill = true)
            }
            "ellipsis" -> {
                circle(5.5f, 12f, 1.4f, fill = true)
                circle(12f, 12f, 1.4f, fill = true)
                circle(18.5f, 12f, 1.4f, fill = true)
            }
            "trash" -> {
                line(4f, 6.4f, 20f, 6.4f)
                path { moveTo(9.2f * s, 6.4f * s); lineTo(9.2f * s, 4f * s); lineTo(14.8f * s, 4f * s); lineTo(14.8f * s, 6.4f * s) }
                path {
                    moveTo(6f * s, 6.4f * s)
                    lineTo(7f * s, 20f * s)
                    lineTo(17f * s, 20f * s)
                    lineTo(18f * s, 6.4f * s)
                }
                line(10f, 10f, 10.4f, 16.6f)
                line(14f, 10f, 13.6f, 16.6f)
            }
            "hand.raised" -> {
                path {
                    moveTo(7.2f * s, 12.6f * s)
                    lineTo(7.2f * s, 6f * s)
                    arcTo(Rect(7.2f * s, 3f * s, 9.8f * s, 9f * s), 180f, 180f, false)
                    lineTo(9.8f * s, 12f * s)
                    lineTo(9.8f * s, 4.4f * s)
                    arcTo(Rect(9.8f * s, 2f * s, 12.4f * s, 7f * s), 180f, 180f, false)
                    lineTo(12.4f * s, 12f * s)
                    lineTo(12.4f * s, 5f * s)
                    arcTo(Rect(12.4f * s, 2.6f * s, 15f * s, 8f * s), 180f, 180f, false)
                    lineTo(15f * s, 13f * s)
                    lineTo(15f * s, 7.2f * s)
                    arcTo(Rect(15f * s, 4.6f * s, 17.6f * s, 10f * s), 180f, 180f, false)
                    lineTo(17.6f * s, 15f * s)
                    arcTo(Rect(9f * s, 10f * s, 17.6f * s, 22f * s), 0f, 160f, false)
                    lineTo(7.2f * s, 12.6f * s)
                    close()
                }
            }
            "exclamationmark.triangle" -> {
                path { moveTo(12f * s, 3.8f * s); lineTo(21f * s, 19.6f * s); lineTo(3f * s, 19.6f * s); close() }
                line(12f, 9.4f, 12f, 14.4f)
                circle(12f, 17f, 0.95f, fill = true)
            }
            "arrow.clockwise" -> {
                path {
                    moveTo(20f * s, 12f * s)
                    arcTo(Rect(4f * s, 4f * s, 20f * s, 20f * s), 0f, -300f, false)
                }
                path { moveTo(20f * s, 4.4f * s); lineTo(20f * s, 8.6f * s); lineTo(15.8f * s, 8.6f * s) }
            }
            "arrow.counterclockwise" -> {
                path {
                    moveTo(4f * s, 12f * s)
                    arcTo(Rect(4f * s, 4f * s, 20f * s, 20f * s), 180f, 300f, false)
                }
                path { moveTo(4f * s, 4.4f * s); lineTo(4f * s, 8.6f * s); lineTo(8.2f * s, 8.6f * s) }
            }
            "play" -> path(fill = true) { moveTo(7f * s, 4.6f * s); lineTo(19.4f * s, 12f * s); lineTo(7f * s, 19.4f * s); close() }
            "pause" -> {
                roundRect(6.6f, 4.8f, 10f, 19.2f, 1.3f, fill = true)
                roundRect(14f, 4.8f, 17.4f, 19.2f, 1.3f, fill = true)
            }
            "megaphone" -> {
                path {
                    moveTo(4f * s, 9.6f * s)
                    lineTo(15.6f * s, 4.4f * s)
                    lineTo(15.6f * s, 19.6f * s)
                    lineTo(4f * s, 14.4f * s)
                    close()
                }
                path { moveTo(4f * s, 14.4f * s); lineTo(6.2f * s, 18.6f * s); lineTo(9.4f * s, 17.6f * s) }
                line(18.2f, 9.4f, 20.6f, 8.4f)
                line(18.2f, 14.6f, 20.6f, 15.6f)
            }
            "person" -> {
                circle(12f, 7.4f, 3.6f)
                path {
                    moveTo(4.6f * s, 20f * s)
                    arcTo(Rect(4.6f * s, 12.4f * s, 19.4f * s, 27.6f * s), 180f, 180f, false)
                }
            }
            "link" -> {
                path { moveTo(9.6f * s, 14.4f * s); arcTo(Rect(3.4f * s, 10.4f * s, 12.4f * s, 17.6f * s), 40f, 260f, false) }
                path { moveTo(14.4f * s, 9.6f * s); arcTo(Rect(11.6f * s, 6.4f * s, 20.6f * s, 13.6f * s), 220f, 260f, false) }
                line(9.4f, 14.6f, 14.6f, 9.4f)
            }
            "heart" -> path {
                moveTo(12f * s, 20.4f * s)
                lineTo(4.6f * s, 12.8f * s)
                arcTo(Rect(4.2f * s, 5f * s, 11.4f * s, 12.2f * s), 90f, 180f, false)
                lineTo(12f * s, 8.2f * s)
                lineTo(12.6f * s, 8.2f * s)
                arcTo(Rect(12.6f * s, 5f * s, 19.8f * s, 12.2f * s), 270f, 180f, false)
                close()
            }
            "circle" -> circle(12f, 12f, 9f, fill = filled)
            "dot" -> circle(12f, 12f, 5f, fill = true)
            else -> {
                // 兜底：一个圆圈，避免漏图标直接崩
                circle(12f, 12f, 9f)
            }
        }
    }
}

private fun DrawScope.roundsOutline(l: Float, t: Float, r: Float, b: Float, rad: Float, color: Color, st: Stroke, s: Float) {
    drawRoundRect(color, Offset(l * s, t * s), Size((r - l) * s, (b - t) * s), CornerRadius(rad * s, rad * s), style = st)
}
