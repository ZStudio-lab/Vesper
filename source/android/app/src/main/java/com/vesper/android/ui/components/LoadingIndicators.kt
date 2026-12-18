package com.vesper.android.ui.components

import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vesper.android.ui.theme.LocalVesperPalette

/**
 * Modern streaming indicator with rotating dots
 */
@Composable
fun StreamingIndicator(
    modifier: Modifier = Modifier,
    text: String = "Generating response..."
) {
    val palette = LocalVesperPalette.current
    
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(palette.bgSurface.copy(alpha = 0.6f))
            .padding(horizontal = 14.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        RotatingDotsIndicator(size = 20.dp)
        Text(
            text = text,
            fontSize = 13.sp,
            color = palette.textSecondary,
            fontWeight = FontWeight.Medium
        )
    }
}

/**
 * Rotating dots loader animation
 */
@Composable
fun RotatingDotsIndicator(
    size: Dp = 24.dp,
    dotCount: Int = 3,
    color: Color = LocalVesperPalette.current.accent
) {
    val infiniteTransition = rememberInfiniteTransition(label = "rotate")
    val rotation by infiniteTransition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(1200, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "rotation"
    )
    
    Canvas(modifier = Modifier.size(size)) {
        val radius = size.toPx() / 2f
        val dotRadius = size.toPx() / 8f
        val angleStep = 360f / dotCount
        
        rotate(rotation) {
            repeat(dotCount) { index ->
                val angle = Math.toRadians((angleStep * index).toDouble())
                val x = center.x + (radius - dotRadius * 2) * Math.cos(angle).toFloat()
                val y = center.y + (radius - dotRadius * 2) * Math.sin(angle).toFloat()
                
                val alpha = 1f - (index * 0.3f)
                drawCircle(
                    color = color.copy(alpha = alpha.coerceIn(0.2f, 1f)),
                    radius = dotRadius,
                    center = Offset(x, y)
                )
            }
        }
    }
}

/**
 * Pulsing circle loader for processing states
 */
@Composable
fun PulsingLoader(
    modifier: Modifier = Modifier,
    color: Color = LocalVesperPalette.current.accent
) {
    val infiniteTransition = rememberInfiniteTransition(label = "pulse")
    val scale by infiniteTransition.animateFloat(
        initialValue = 0.8f,
        targetValue = 1.2f,
        animationSpec = infiniteRepeatable(
            animation = tween(1000, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "scale"
    )
    val alpha by infiniteTransition.animateFloat(
        initialValue = 0.3f,
        targetValue = 0.8f,
        animationSpec = infiniteRepeatable(
            animation = tween(1000, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "alpha"
    )
    
    Box(
        modifier = modifier
            .scale(scale)
            .size(40.dp)
            .clip(CircleShape)
            .background(color.copy(alpha = alpha))
    )
}

/**
 * Thinking dots animation (3 bouncing dots)
 */
@Composable
fun ThinkingDotsAnimation(
    modifier: Modifier = Modifier,
    color: Color = LocalVesperPalette.current.accent
) {
    Row(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        repeat(3) { index ->
            BouncingDot(
                color = color,
                delayMillis = index * 150
            )
        }
    }
}

@Composable
private fun BouncingDot(
    color: Color,
    delayMillis: Int = 0
) {
    val infiniteTransition = rememberInfiniteTransition(label = "bounce")
    val offsetY by infiniteTransition.animateFloat(
        initialValue = 0f,
        targetValue = -8f,
        animationSpec = infiniteRepeatable(
            animation = tween(600, delayMillis = delayMillis, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "offsetY"
    )
    
    Box(
        modifier = Modifier
            .size(8.dp)
            .offset(y = offsetY.dp)
            .clip(CircleShape)
            .background(color)
    )
}

/**
 * Skeleton loader for content loading
 */
@Composable
fun SkeletonLoader(
    modifier: Modifier = Modifier,
    cornerRadius: Dp = 8.dp
) {
    val palette = LocalVesperPalette.current
    val infiniteTransition = rememberInfiniteTransition(label = "shimmer")
    val alpha by infiniteTransition.animateFloat(
        initialValue = 0.3f,
        targetValue = 0.6f,
        animationSpec = infiniteRepeatable(
            animation = tween(1000, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "alpha"
    )
    
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(cornerRadius))
            .background(palette.bgSurface.copy(alpha = alpha))
    )
}

/**
 * Wave loader for audio/voice input
 */
@Composable
fun WaveLoader(
    modifier: Modifier = Modifier,
    barCount: Int = 5,
    color: Color = LocalVesperPalette.current.accent
) {
    Row(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        repeat(barCount) { index ->
            AnimatedWaveBar(
                color = color,
                delayMillis = index * 100
            )
        }
    }
}

@Composable
private fun AnimatedWaveBar(
    color: Color,
    delayMillis: Int = 0
) {
    val infiniteTransition = rememberInfiniteTransition(label = "wave")
    val height by infiniteTransition.animateFloat(
        initialValue = 8f,
        targetValue = 24f,
        animationSpec = infiniteRepeatable(
            animation = tween(500, delayMillis = delayMillis, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "height"
    )
    
    Box(
        modifier = Modifier
            .width(3.dp)
            .height(height.dp)
            .clip(RoundedCornerShape(2.dp))
            .background(color)
    )
}

/**
 * Circular progress with percentage
 */
@Composable
fun CircularProgressWithLabel(
    progress: Float,
    modifier: Modifier = Modifier,
    label: String = "",
    size: Dp = 48.dp
) {
    val palette = LocalVesperPalette.current
    
    Box(
        modifier = modifier.size(size),
        contentAlignment = Alignment.Center
    ) {
        CircularProgressIndicator(
            progress = { progress },
            modifier = Modifier.fillMaxSize(),
            color = palette.accent,
            strokeWidth = 3.dp,
            trackColor = palette.bgSurface,
            strokeCap = StrokeCap.Round
        )
        
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Text(
                text = "${(progress * 100).toInt()}%",
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                color = palette.textPrimary
            )
            if (label.isNotEmpty()) {
                Text(
                    text = label,
                    fontSize = 8.sp,
                    color = palette.textMuted
                )
            }
        }
    }
}
