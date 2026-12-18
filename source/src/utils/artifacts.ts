import { ArtifactItem, ArtifactType, Message } from '../../shared/types';

export type MessageSegment =
  | { kind: 'markdown'; content: string }
  | {
      kind: 'artifact';
      identifier: string;
      title: string;
      artifactType: ArtifactType;
      language?: string;
      content: string;
      isStreaming: boolean;
    };

export function mapMimeToArtifactType(mime: string, language?: string): ArtifactType {
  const lower = (mime || '').toLowerCase();
  if (lower.includes('docx') || lower.includes('word')) return 'docx';
  if (lower.includes('xlsx') || lower.includes('excel') || lower.includes('sheet')) return 'xlsx';
  if (lower.includes('pptx') || lower.includes('powerpoint') || lower.includes('slide')) return 'pptx';
  if (lower.includes('video')) return 'video';
  if (lower.includes('react') || lower === 'jsx' || lower === 'tsx') return 'react';
  if (lower.includes('html')) return 'html';
  if (lower.includes('svg')) return 'svg';
  if (lower.includes('mermaid')) return 'mermaid';
  if (lower.includes('markdown')) return 'markdown';
  if (language === 'mermaid') return 'mermaid';
  if (language === 'svg') return 'svg';
  if (language === 'html') return 'html';
  return 'code';
}

const OPEN_TAG_RE = /<(vesperArtifact|antArtifact)\s+([^>]*)>/gi;

function parseAttributes(attrStr: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /(\w+)="([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(attrStr)) !== null) {
    attrs[m[1]] = m[2];
  }
  return attrs;
}

/**
 * Splits a message's text content into alternating markdown & artifact segments.
 * Also supports partially streamed (not yet closed) artifact tags so live preview updates smoothly.
 */
export function parseMessageSegments(content: string): MessageSegment[] {
  const segments: MessageSegment[] = [];
  OPEN_TAG_RE.lastIndex = 0;
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = OPEN_TAG_RE.exec(content)) !== null) {
    const tagName = match[1];
    const attrs = parseAttributes(match[2]);
    const before = content.slice(cursor, match.index);
    if (before.trim()) {
      segments.push({ kind: 'markdown', content: before });
    }

    const bodyStart = match.index + match[0].length;
    const closeTag = `</${tagName}>`;
    const closeIdx = content.indexOf(closeTag, bodyStart);

    const artifactType = mapMimeToArtifactType(attrs.type || '', attrs.language);
    const identifier = attrs.identifier || `artifact-${match.index}`;
    const title = attrs.title || 'Untitled Artifact';

    if (closeIdx === -1) {
      const partial = content.slice(bodyStart).replace(/^\r?\n/, '');
      segments.push({
        kind: 'artifact',
        identifier,
        title,
        artifactType,
        language: attrs.language,
        content: partial,
        isStreaming: true,
      });
      cursor = content.length;
      break;
    } else {
      const body = content.slice(bodyStart, closeIdx).replace(/^\r?\n/, '').replace(/\r?\n$/, '');
      segments.push({
        kind: 'artifact',
        identifier,
        title,
        artifactType,
        language: attrs.language,
        content: body,
        isStreaming: false,
      });
      cursor = closeIdx + closeTag.length;
      OPEN_TAG_RE.lastIndex = cursor;
    }
  }

  if (cursor < content.length) {
    const tail = content.slice(cursor);
    if (tail.trim()) {
      segments.push({ kind: 'markdown', content: tail });
    }
  }

  return segments;
}

/**
 * Extracts all versioned Artifacts across all messages in a conversation.
 */
export function extractConversationArtifacts(
  conversationId: string,
  messages: Message[]
): ArtifactItem[] {
  const versionMap = new Map<string, number>();
  const items: ArtifactItem[] = [];

  for (const msg of messages) {
    if (msg.role !== 'assistant') continue;
    const segs = parseMessageSegments(msg.content);
    for (const seg of segs) {
      if (seg.kind !== 'artifact') continue;
      const nextVer = (versionMap.get(seg.identifier) || 0) + 1;
      versionMap.set(seg.identifier, nextVer);
      items.push({
        id: `${msg.id}::${seg.identifier}::v${nextVer}`,
        identifier: seg.identifier,
        title: seg.title,
        type: seg.artifactType,
        language: seg.language,
        content: seg.content,
        messageId: msg.id,
        conversationId,
        version: nextVer,
        createdAt: msg.createdAt,
      });
    }

    for (const tc of msg.toolCalls || []) {
      if (tc.toolName === 'video_edit' && tc.status === 'completed' && tc.result) {
        const pathMatch = /Path:\s*(.+)$/m.exec(tc.result);
        const outputPath = pathMatch?.[1]?.trim();
        if (!outputPath) continue;
        const identifier = `video-edit-${tc.id}`;
        const nextVer = (versionMap.get(identifier) || 0) + 1;
        versionMap.set(identifier, nextVer);
        const title = String(tc.args?.title || 'Edited Video');
        items.push({
          id: `${msg.id}::${identifier}::v${nextVer}`,
          identifier,
          title,
          type: 'video',
          language: 'mp4',
          content: JSON.stringify({
            outputPath,
            summary: tc.result,
          }),
          messageId: msg.id,
          conversationId,
          version: nextVer,
          createdAt: msg.createdAt,
        });
      } else if (
        (tc.toolName === 'create_word_doc' ||
          tc.toolName === 'create_excel_workbook' ||
          tc.toolName === 'create_powerpoint_deck') &&
        tc.status === 'completed' &&
        tc.result
      ) {
        const pathMatch = /:\s*(.+)$/m.exec(tc.result);
        const outputPath = pathMatch?.[1]?.trim();
        if (!outputPath) continue;
        const type: ArtifactType =
          tc.toolName === 'create_word_doc'
            ? 'docx'
            : tc.toolName === 'create_excel_workbook'
              ? 'xlsx'
              : 'pptx';
        const identifier = `office-${type}-${tc.id}`;
        const nextVer = (versionMap.get(identifier) || 0) + 1;
        versionMap.set(identifier, nextVer);
        const title = String(
          tc.args?.title ||
            (type === 'docx'
              ? 'Word Document'
              : type === 'xlsx'
                ? 'Excel Workbook'
                : 'PowerPoint Deck')
        );
        items.push({
          id: `${msg.id}::${identifier}::v${nextVer}`,
          identifier,
          title,
          type,
          language: type,
          content: JSON.stringify({
            outputPath,
            args: tc.args || {},
            summary: tc.result,
          }),
          messageId: msg.id,
          conversationId,
          version: nextVer,
          createdAt: msg.createdAt,
        });
      }
    }
  }

  return items;
}
