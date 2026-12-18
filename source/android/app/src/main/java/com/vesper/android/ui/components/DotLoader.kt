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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.vesper.android.ui.theme.LocalVesperPalette
import kotlin.math.cos
import kotlin.math.sin

/**
 * Morphing dot loader.
 *
 * - 3 dots rest in a row, periodically spin into a circular orbit, then settle back.
 * - 4 dots rest in a square, periodically spin into a circular orbit, then settle back.
 */
@Composable
fun DotLoader(
    modifier: Modifier = Modifier,
    dots: Int = 3,
    size: Dp = 22.dp,
    color: Color = LocalVesperPalette.current.accent
) {
    val count = if (dots == 4) 4 else 3
    val transition = rememberInfiniteTransition(label = "dotLoader$count")
    val progress by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(
                durationMillis = if (count == 4) 2400 else 2600,
                easing = LinearEasing
            ),
            repeatMode = RepeatMode.Restart
        ),
        label = "dotLoaderProgress"
    )

    val restPositions = if (count == 4) {
        arrayOf(
            Offset(0.24f, 0.24f),
            Offset(0.76f, 0.24f),
            Offset(0.76f, 0.76f),
            Offset(0.24f, 0.76f)
        )
    } else {
        arrayOf(
            Offset(0.20f, 0.50f),
            Offset(0.50f, 0.50f),
            Offset(0.80f, 0.50f)
        )
    }
    val baseAngles = if (count == 4) {
        floatArrayOf(225f, 315f, 45f, 135f)
    } else {
        floatArrayOf(180f, -60f, 60f)
    }
    val morphStart = if (count == 4) 0.14f else 0.18f
    val spinStart = if (count == 4) 0.30f else 0.36f
    val spinEnd = if (count == 4) 0.68f else 0.78f
    val morphEnd = if (count == 4) 0.84f else 0.94f

    Canvas(modifier = modifier.size(size)) {
        val t = progress
        val w = this.size.width
        val h = this.size.height
        val dotRadius = w * 0.09f
        val orbitRadius = 0.30f
        val spinT = ((t - spinStart) / (spinEnd - spinStart)).coerceIn(0f, 1f)
        val spinAngle = 360f * spinT

        for (i in 0 until count) {
            val rest = restPositions[i]
            val startAngle = baseAngles[i]
            val orbitStart = polar(0.5f, 0.5f, orbitRadius, startAngle)
            val pos: Offset = when {
                t < morphStart -> rest
                t < spinStart -> lerpOffset(
                    rest,
                    orbitStart,
                    smoothStep((t - morphStart) / (spinStart - morphStart))
                )
                t < spinEnd -> polar(0.5f, 0.5f, orbitRadius, startAngle + spinAngle)
                t < morphEnd -> lerpOffset(
                    orbitStart,
                    rest,
                    smoothStep((t - spinEnd) / (morphEnd - spinEnd))
                )
                else -> rest
            }
            drawCircle(
                color = color,
                radius = dotRadius,
                center = Offset(pos.x * w, pos.y * h)
            )
        }
    }
}

private fun polar(cx: Float, cy: Float, radius: Float, degrees: Float): Offset {
    val rad = Math.toRadians(degrees.toDouble())
    return Offset(
        x = cx + radius * cos(rad).toFloat(),
        y = cy + radius * sin(rad).toFloat()
    )
}

private fun lerpOffset(a: Offset, b: Offset, t: Float): Offset {
    val clamped = t.coerceIn(0f, 1f)
    return Offset(
        x = a.x + (b.x - a.x) * clamped,
        y = a.y + (b.y - a.y) * clamped
    )
}

private fun smoothStep(t: Float): Float {
    val x = t.coerceIn(0f, 1f)
    return x * x * (3f - 2f * x)
}
