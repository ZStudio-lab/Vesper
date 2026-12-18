package com.vesper.android.ui.components

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vesper.android.ui.theme.LocalVesperPalette

/**
 * Three softly pulsing dots used while Vesper is thinking or streaming.
 */
@Composable
fun ThinkingDots(
    modifier: Modifier = Modifier,
    dotSize: Dp = 6.dp,
    color: Color = LocalVesperPalette.current.accent
) {
    Row(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        repeat(3) { index ->
            val transition = rememberInfiniteTransition(label = "thinkingDot$index")
            val value by transition.animateFloat(
                initialValue = 0.35f,
                targetValue = 1f,
                animationSpec = infiniteRepeatable(
                    animation = tween(
                        durationMillis = 700,
                        delayMillis = index * 140,
                        easing = FastOutSlowInEasing
                    ),
                    repeatMode = RepeatMode.Reverse
                ),
                label = "dotPulse$index"
            )
            Box(
                modifier = Modifier
                    .size(dotSize)
                    .scale(0.75f + 0.25f * value)
                    .alpha(value)
                    .background(color, CircleShape)
            )
        }
    }
}

@Composable
fun ThinkingStatusRow(
    text: String,
    modifier: Modifier = Modifier
) {
    val palette = LocalVesperPalette.current
    Row(
        modifier = modifier.heightIn(min = 24.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(text = text, fontSize = 13.sp, lineHeight = 19.sp, color = palette.textSecondary)
    }
}
