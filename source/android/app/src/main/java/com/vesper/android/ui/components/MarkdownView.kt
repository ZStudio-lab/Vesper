package com.vesper.android.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vesper.android.ui.theme.LocalVesperPalette
import com.vesper.android.ui.theme.VesperPalette
import kotlinx.coroutines.delay

private sealed class MdBlock {
    data class Heading(val level: Int, val text: String) : MdBlock()
    data class Code(val lang: String, val body: String) : MdBlock()
    data class Quote(val text: String) : MdBlock()
    data class ListItems(val items: List<MdListItem>) : MdBlock()
    data object Divider : MdBlock()
    data class Paragraph(val text: String) : MdBlock()
}

private data class MdListItem(val marker: String, val text: String, val numbered: Boolean)

private val NUMBERED_ITEM_RE = Regex("""^(\d+\.)\s+(.*)$""")

@Composable
fun MarkdownView(
    markdown: String,
    useSerifProse: Boolean = true,
    modifier: Modifier = Modifier
) {
    val palette = LocalVesperPalette.current
    val blocks = remember(markdown) { parseMarkdown(markdown) }
    val proseFont = if (useSerifProse) FontFamily.Serif else FontFamily.SansSerif

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(9.dp)
    ) {
        blocks.forEach { block ->
            when (block) {
                is MdBlock.Heading -> {
                    val size = when (block.level) {
                        1 -> 21.sp
                        2 -> 18.5.sp
                        3 -> 16.5.sp
                        else -> 15.5.sp
                    }
                    SelectionContainer {
                        Text(
                            text = parseInline(block.text, palette),
                            fontFamily = proseFont,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = size,
                            lineHeight = size * 1.35f,
                            color = palette.textPrimary
                        )
                    }
                }
                is MdBlock.Code -> CodeBlockCard(block.lang, block.body)
                is MdBlock.Quote -> {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(palette.bgSurface)
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(width = 3.dp, height = 22.dp)
                                .background(palette.accent, RoundedCornerShape(2.dp))
                        )
                        SelectionContainer {
                            Text(
                                text = parseInline(block.text, palette),
                                fontFamily = proseFont,
                                fontSize = 14.5.sp,
                                lineHeight = 22.sp,
                                color = palette.textSecondary,
                                modifier = Modifier.weight(1f)
                            )
                        }
                    }
                }
                is MdBlock.ListItems -> {
                    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        block.items.forEach { item ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(start = 2.dp),
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Text(
                                    text = item.marker,
                                    fontWeight = if (item.numbered) FontWeight.SemiBold else FontWeight.Bold,
                                    color = palette.accent,
                                    fontSize = 14.5.sp,
                                    lineHeight = 23.5.sp,
                                    modifier = Modifier.widthIn(min = 16.dp)
                                )
                                SelectionContainer(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = parseInline(item.text, palette),
                                        fontFamily = proseFont,
                                        fontSize = 15.5.sp,
                                        lineHeight = 23.5.sp,
                                        color = palette.textPrimary
                                    )
                                }
                            }
                        }
                    }
                }
                MdBlock.Divider -> {
                    HorizontalDivider(
                        color = palette.borderSubtle,
                        modifier = Modifier.padding(vertical = 4.dp)
                    )
                }
                is MdBlock.Paragraph -> {
                    SelectionContainer {
                        Text(
                            text = parseInline(block.text, palette),
                            fontFamily = proseFont,
                            fontSize = 15.5.sp,
                            lineHeight = 24.5.sp,
                            color = palette.textPrimary
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun CodeBlockCard(lang: String, code: String) {
    val palette = LocalVesperPalette.current
    val clipboard = LocalClipboardManager.current
    var copied by remember { mutableStateOf(false) }

    LaunchedEffect(copied) {
        if (copied) {
            delay(1600)
            copied = false
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .border(1.dp, palette.borderSubtle, RoundedCornerShape(14.dp))
            .background(palette.codeBg)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(palette.codeHeader)
                .padding(start = 12.dp, end = 4.dp, top = 2.dp, bottom = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = lang.ifBlank { "code" }.uppercase(),
                fontFamily = FontFamily.Monospace,
                fontSize = 10.5.sp,
                letterSpacing = 0.6.sp,
                fontWeight = FontWeight.Medium,
                color = palette.textMuted
            )
            IconButton(
                onClick = {
                    clipboard.setText(AnnotatedString(code))
                    copied = true
                },
                modifier = Modifier.size(30.dp)
            ) {
                Icon(
                    imageVector = if (copied) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                    contentDescription = if (copied) "Copied" else "Copy code",
                    tint = if (copied) palette.success else palette.textMuted,
                    modifier = Modifier.size(15.dp)
                )
            }
        }
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 13.dp, vertical = 11.dp)
        ) {
            Text(
                text = code,
                fontFamily = FontFamily.Monospace,
                fontSize = 12.5.sp,
                lineHeight = 19.sp,
                color = palette.textPrimary
            )
        }
    }
}

private fun parseInline(text: String, palette: VesperPalette): AnnotatedString = buildAnnotatedString {
    var i = 0
    while (i < text.length) {
        when {
            text.startsWith("**", i) -> {
                val end = text.indexOf("**", i + 2)
                if (end != -1) {
                    withStyle(SpanStyle(fontWeight = FontWeight.SemiBold, color = palette.textPrimary)) {
                        append(text.substring(i + 2, end))
                    }
                    i = end + 2
                } else {
                    append('*')
                    i++
                }
            }
            text[i] == '[' -> {
                val closeBracket = text.indexOf(']', i + 1)
                val openParen = if (closeBracket != -1 && closeBracket + 1 < text.length && text[closeBracket + 1] == '(') closeBracket + 1 else -1
                val closeParen = if (openParen != -1) text.indexOf(')', openParen + 1) else -1
                if (closeBracket != -1 && openParen != -1 && closeParen != -1) {
                    val label = text.substring(i + 1, closeBracket).ifBlank { "link" }
                    val url = text.substring(openParen + 1, closeParen).trim()
                    if (url.startsWith("http://") || url.startsWith("https://")) {
                        withLink(
                            LinkAnnotation.Url(
                                url = url,
                                styles = TextLinkStyles(
                                    style = SpanStyle(
                                        color = palette.accent,
                                        fontWeight = FontWeight.Medium,
                                        textDecoration = TextDecoration.Underline
                                    )
                                )
                            )
                        ) {
                            append(label)
                        }
                        i = closeParen + 1
                    } else {
                        append(text[i])
                        i++
                    }
                } else {
                    append(text[i])
                    i++
                }
            }
            text[i] == '`' -> {
                val end = text.indexOf('`', i + 1)
                if (end != -1) {
                    withStyle(
                        SpanStyle(
                            fontFamily = FontFamily.Monospace,
                            fontSize = 13.5.sp,
                            background = palette.bgSurface,
                            color = palette.textPrimary
                        )
                    ) {
                        append(text.substring(i + 1, end))
                    }
                    i = end + 1
                } else {
                    append('`')
                    i++
                }
            }
            text[i] == '*' && (i == 0 || text[i - 1] != '*') -> {
                val end = text.indexOf('*', i + 1)
                if (end != -1 && end > i + 1) {
                    withStyle(SpanStyle(fontStyle = FontStyle.Italic)) {
                        append(text.substring(i + 1, end))
                    }
                    i = end + 1
                } else {
                    append('*')
                    i++
                }
            }
            else -> {
                append(text[i])
                i++
            }
        }
    }
}

private fun parseMarkdown(input: String): List<MdBlock> {
    val out = mutableListOf<MdBlock>()
    val lines = input.replace("\r\n", "\n").split("\n")
    var i = 0
    val paraBuf = StringBuilder()

    fun flushPara() {
        if (paraBuf.isNotEmpty()) {
            out += MdBlock.Paragraph(paraBuf.toString().trim())
            paraBuf.setLength(0)
        }
    }

    fun isBullet(line: String): Boolean =
        line.startsWith("- ") || line.startsWith("* ") || line.startsWith("• ") || line.startsWith("+ ")

    while (i < lines.size) {
        val line = lines[i]
        val trimmed = line.trim()

        if (trimmed.startsWith("```")) {
            flushPara()
            val lang = trimmed.removePrefix("```").trim()
            val codeBuf = StringBuilder()
            i++
            while (i < lines.size && !lines[i].trim().startsWith("```")) {
                if (codeBuf.isNotEmpty()) codeBuf.append('\n')
                codeBuf.append(lines[i])
                i++
            }
            out += MdBlock.Code(lang, codeBuf.toString())
            i++
            continue
        }

        if (trimmed.isEmpty()) {
            flushPara()
            i++
            continue
        }

        if (trimmed == "---" || trimmed == "***") {
            flushPara()
            out += MdBlock.Divider
            i++
            continue
        }

        if (trimmed.startsWith("#")) {
            val hashes = trimmed.takeWhile { it == '#' }.length
            if (hashes in 1..4 && trimmed.length > hashes && trimmed[hashes] == ' ') {
                flushPara()
                out += MdBlock.Heading(hashes, trimmed.drop(hashes + 1).trim())
                i++
                continue
            }
        }

        if (trimmed.startsWith(">")) {
            flushPara()
            out += MdBlock.Quote(trimmed.removePrefix(">").trim())
            i++
            continue
        }

        val firstNumbered = NUMBERED_ITEM_RE.find(trimmed)
        if (firstNumbered != null || isBullet(trimmed)) {
            flushPara()
            val items = mutableListOf<MdListItem>()
            while (i < lines.size) {
                val t = lines[i].trim()
                if (t.isEmpty()) break
                val numbered = NUMBERED_ITEM_RE.find(t)
                when {
                    numbered != null -> {
                        items += MdListItem(
                            marker = numbered.groupValues[1],
                            text = numbered.groupValues[2].trim(),
                            numbered = true
                        )
                        i++
                    }
                    isBullet(t) -> {
                        items += MdListItem(
                            marker = "•",
                            text = t.drop(2).trim(),
                            numbered = false
                        )
                        i++
                    }
                    else -> break
                }
            }
            if (items.isNotEmpty()) {
                out += MdBlock.ListItems(items)
            }
            continue
        }

        if (paraBuf.isNotEmpty()) paraBuf.append(' ')
        paraBuf.append(trimmed)
        i++
    }
    flushPara()
    return out
}
