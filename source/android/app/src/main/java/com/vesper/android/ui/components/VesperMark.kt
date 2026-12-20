package com.vesper.android.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.vesper.android.R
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

    val rotation = if (spinning) {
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

    val pulseAlpha = if (thinking) {
        val transition = rememberInfiniteTransition(label = "vesperMarkPulse")
        val value by transition.animateFloat(
            initialValue = 1f,
            targetValue = 0.5f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 900, easing = LinearEasing),
                repeatMode = RepeatMode.Reverse
            ),
            label = "pulse"
        )
        value
    } else {
        1f
    }

    val motionModifier = Modifier.graphicsLayer {
        rotationZ = rotation
        alpha = pulseAlpha
    }

    if (boxed) {
        val shape = RoundedCornerShape(size * 0.26f)
        Box(
            modifier = modifier
                .size(size)
                .then(motionModifier)
                .clip(shape)
                .background(
                    Brush.linearGradient(
                        colors = listOf(Color(0xFF6B8FFF), Color(0xFF3B5CF6))
                    )
                )
                .border(1.dp, Color.White.copy(alpha = 0.16f), shape),
            contentAlignment = Alignment.Center
        ) {
            Image(
                painter = painterResource(id = R.drawable.ic_vesper_mark),
                contentDescription = null,
                colorFilter = ColorFilter.tint(Color(0xFFFAFAFA)),
                contentScale = ContentScale.Fit,
                modifier = Modifier.size(size * 0.64f)
            )
        }
    } else {
        Image(
            painter = painterResource(id = R.drawable.ic_vesper_mark),
            contentDescription = null,
            colorFilter = ColorFilter.tint(palette.accent),
            contentScale = ContentScale.Fit,
            modifier = modifier
                .size(size)
                .then(motionModifier)
        )
    }
}
