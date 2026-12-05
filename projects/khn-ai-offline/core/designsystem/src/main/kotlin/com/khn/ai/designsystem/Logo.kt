package com.khn.ai.designsystem

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/**
 * KHN AI identity mark: a hexagonal frame holding three linked nodes, with an orbit arc that turns
 * slowly when [animated]. Abstract by design (no avatar or character).
 */
@Composable
fun KhnLogo(
    modifier: Modifier = Modifier,
    size: Dp = 72.dp,
    animated: Boolean = true,
    contentDescription: String? = null,
) {
    val primary = MaterialTheme.colorScheme.primary
    val second = LocalKhnSecondAccent.current
    val motion = LocalKhnMotion.current
    val spin = if (animated && motion.enabled) {
        val transition = rememberInfiniteTransition(label = "logo")
        val angle by transition.animateFloat(
            initialValue = 0f,
            targetValue = 360f,
            animationSpec = infiniteRepeatable(tween((9000 / motion.scale.coerceAtLeast(0.3f)).toInt(), easing = LinearEasing), RepeatMode.Restart),
            label = "orbit",
        )
        angle
    } else {
        30f
    }
    val semantics = if (contentDescription != null) Modifier.semantics { this.contentDescription = contentDescription } else Modifier
    Canvas(modifier.size(size).then(semantics)) {
        val w = this.size.minDimension
        val c = Offset(this.size.width / 2, this.size.height / 2)
        val brush = Brush.linearGradient(listOf(primary, second), start = Offset.Zero, end = Offset(w, w))
        val stroke = w * 0.055f

        // Hexagon frame.
        val r = w * 0.40f
        val hex = Path().apply {
            for (i in 0..5) {
                val a = PI / 3 * i - PI / 2
                val p = Offset(c.x + r * cos(a).toFloat(), c.y + r * sin(a).toFloat())
                if (i == 0) moveTo(p.x, p.y) else lineTo(p.x, p.y)
            }
            close()
        }
        drawPath(hex, brush, style = Stroke(width = stroke, cap = StrokeCap.Round))

        // Three linked nodes (the assistant's "network").
        val nr = w * 0.19f
        val nodes = (0..2).map { i ->
            val a = 2 * PI / 3 * i - PI / 2
            Offset(c.x + nr * cos(a).toFloat(), c.y + nr * sin(a).toFloat())
        }
        for (i in nodes.indices) {
            drawLine(brush, nodes[i], nodes[(i + 1) % 3], strokeWidth = stroke * 0.6f, cap = StrokeCap.Round)
            drawLine(brush, nodes[i], c, strokeWidth = stroke * 0.45f, cap = StrokeCap.Round)
        }
        nodes.forEach { drawCircle(brush, radius = w * 0.055f, center = it) }
        drawCircle(brush, radius = w * 0.07f, center = c)

        // Orbit arc.
        rotate(spin, c) {
            val or = w * 0.48f
            drawArc(
                brush = brush,
                startAngle = 0f,
                sweepAngle = 70f,
                useCenter = false,
                topLeft = Offset(c.x - or, c.y - or),
                size = Size(or * 2, or * 2),
                style = Stroke(width = stroke * 0.7f, cap = StrokeCap.Round),
                alpha = 0.85f,
            )
        }
    }
}
