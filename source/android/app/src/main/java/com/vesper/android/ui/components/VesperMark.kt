package com.vesper.android.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.vesper.android.ui.theme.LocalVesperPalette

@Composable
fun VesperMark(
    size: Dp = 24.dp,
    boxed: Boolean = false,
    spinning: Boolean = false,
    thinking: Boolean = false,
    modifier: Modifier = Modifier
) {
    val palette = LocalVesperPalette.current

    // Only spin up infinite animations when the mark actually needs them.
    val angle = if (spinning) {
        val transition = rememberInfiniteTransition(label = "vesperMarkSpin")
        val value by transition.animateFloat(
            initialValue = 0f,
            targetValue = 360f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 3200, easing = LinearEasing),
                repeatMode = RepeatMode.Restart
            ),
            label = "spin"
        )
        value
    } else {
        0f
    }

    val pulse = if (thinking) {
        val transition = rememberInfiniteTransition(label = "vesperMarkPulse")
        val value by transition.animateFloat(
            initialValue = 0.05f,
            targetValue = 0.22f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 1100, easing = LinearEasing),
                repeatMode = RepeatMode.Reverse
            ),
            label = "pulse"
        )
        value
    } else {
        0f
    }

    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val center = Offset(w / 2f, h / 2f)

        if (boxed) {
            drawRoundRect(
                brush = Brush.linearGradient(
                    colors = listOf(Color(0xFFE88768), Color(0xFFC65D3B)),
                    start = Offset(0f, 0f),
                    end = Offset(w, h)
                ),
                cornerRadius = CornerRadius(w * 0.26f, w * 0.26f)
            )
        } else if (thinking) {
            drawCircle(
                color = palette.accent.copy(alpha = pulse),
                radius = w * 0.5f,
                center = center
            )
        }

        val strokeColor = if (boxed) Color(0xFFFFFBF7) else palette.accent
        val innerR = w * 0.11f
        val outerR = w * if (boxed) 0.33f else 0.39f
        val strokeW = w * 0.072f

        rotate(degrees = angle, pivot = center) {
            for (i in 0 until 10) {
                rotate(degrees = i * 36f, pivot = center) {
                    drawLine(
                        color = strokeColor,
                        start = Offset(center.x, center.y - innerR),
                        end = Offset(center.x, center.y - outerR),
                        strokeWidth = strokeW,
                        cap = StrokeCap.Round
                    )
                }
            }
            drawCircle(
                color = strokeColor,
                radius = w * 0.068f,
                center = center
            )
        }
    }
}
