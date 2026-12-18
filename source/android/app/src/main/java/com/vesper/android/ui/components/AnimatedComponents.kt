package com.vesper.android.ui.components

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.graphicsLayer

/**
 * Animated message entrance with slide + fade
 */
@Composable
fun AnimatedMessageEntry(
    visible: Boolean = true,
    delayMillis: Int = 0,
    content: @Composable () -> Unit
) {
    AnimatedVisibility(
        visible = visible,
        enter = fadeIn(
            animationSpec = tween(300, delayMillis = delayMillis, easing = FastOutSlowInEasing)
        ) + slideInVertically(
            animationSpec = tween(300, delayMillis = delayMillis, easing = FastOutSlowInEasing),
            initialOffsetY = { it / 3 }
        ),
        exit = fadeOut(
            animationSpec = tween(200, easing = LinearOutSlowInEasing)
        ) + shrinkVertically(
            animationSpec = tween(200, easing = LinearOutSlowInEasing)
        )
    ) {
        content()
    }
}

/**
 * Pulsing dot indicator for streaming
 */
@Composable
fun PulsingDot(
    modifier: Modifier = Modifier,
    delayMillis: Int = 0
) {
    val infiniteTransition = rememberInfiniteTransition(label = "pulse")
    val scale by infiniteTransition.animateFloat(
        initialValue = 0.6f,
        targetValue = 1.0f,
        animationSpec = infiniteRepeatable(
            animation = tween(800, delayMillis = delayMillis, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "dotScale"
    )
    val alpha by infiniteTransition.animateFloat(
        initialValue = 0.4f,
        targetValue = 1.0f,
        animationSpec = infiniteRepeatable(
            animation = tween(800, delayMillis = delayMillis, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "dotAlpha"
    )
    
    Box(
        modifier = modifier
            .scale(scale)
            .graphicsLayer { this.alpha = alpha }
    )
}

/**
 * Smooth scale + fade entrance
 */
@Composable
fun ScaleInAnimation(
    visible: Boolean = true,
    content: @Composable () -> Unit
) {
    AnimatedVisibility(
        visible = visible,
        enter = fadeIn(tween(250, easing = FastOutSlowInEasing)) + 
                scaleIn(tween(250, easing = FastOutSlowInEasing), initialScale = 0.85f),
        exit = fadeOut(tween(150, easing = LinearOutSlowInEasing)) + 
               scaleOut(tween(150, easing = LinearOutSlowInEasing), targetScale = 0.95f)
    ) {
        content()
    }
}

/**
 * Expandable content with smooth size animation
 */
@Composable
fun ExpandableContent(
    expanded: Boolean,
    content: @Composable () -> Unit
) {
    AnimatedVisibility(
        visible = expanded,
        enter = fadeIn(tween(200)) + expandVertically(tween(300, easing = FastOutSlowInEasing)),
        exit = fadeOut(tween(150)) + shrinkVertically(tween(200, easing = LinearOutSlowInEasing))
    ) {
        content()
    }
}
