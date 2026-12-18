import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { McpToolInfo } from '../../shared/types';

export const BUILTIN_OFFICE_SERVER = 'office';

export const OFFICE_TOOLS: McpToolInfo[] = [
  {
    serverName: BUILTIN_OFFICE_SERVER,
    name: 'read_office_document',
    description:
      'Read and extract structured text, tables, or slides from Microsoft Office files (.docx, .xlsx, .pptx).',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: { type: 'string', description: 'Absolute path to the .docx, .xlsx, or .pptx file.' },
      },
      required: ['file_path'],
    },
  },
  {
    serverName: BUILTIN_OFFICE_SERVER,
    name: 'create_word_doc',
    description:
      'Create a real Microsoft Word (.docx) document with headings, paragraphs, bullet points, and tables.',
    inputSchema: {
      type: 'object',
      properties: {
        output_path: { type: 'string', description: 'Output .docx path (or filename to save in Documents).' },
        title: { type: 'string', description: 'Document title.' },
        sections: {
          type: 'array',
          description: 'Ordered sections of content.',
          items: {
            type: 'object',
            properties: {
              heading: { type: 'string' },
              paragraphs: { type: 'array', items: { type: 'string' } },
              bullets: { type: 'array', items: { type: 'string' } },
              table: {
                type: 'array',
                items: { type: 'array', items: { type: 'string' } },
              },
            },
          },
        },
      },
      required: ['sections'],
    },
  },
  {
    serverName: BUILTIN_OFFICE_SERVER,
    name: 'create_excel_workbook',
    description:
      'Create a real Microsoft Excel (.xlsx) workbook with one or more worksheets, headers, and rows.',
    inputSchema: {
      type: 'object',
      properties: {
        output_path: { type: 'string', description: 'Output .xlsx path (or filename to save in Documents).' },
        sheets: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              rows: {
                type: 'array',
                items: { type: 'array', items: { type: ['string', 'number', 'boolean'] } },
              },
            },
            required: ['name', 'rows'],
          },
        },
      },
      required: ['sheets'],
    },
  },
  {
    serverName: BUILTIN_OFFICE_SERVER,
    name: 'create_powerpoint_deck',
    description:
      'Create a full-featured, 16:9 widescreen Microsoft PowerPoint (.pptx) presentation with themes, solid/gradient backgrounds, slide transitions, entrance animations, two-column layouts, tables, and speaker notes.',
    inputSchema: {
      type: 'object',
      properties: {
        output_path: { type: 'string', description: 'Output .pptx path (or filename to save in Documents).' },
        title: { type: 'string', description: 'Presentation title.' },
        subtitle: { type: 'string', description: 'Optional subtitle for the title slide.' },
        theme: {
          type: 'string',
          enum: ['dark', 'light', 'ocean', 'corporate', 'sunset'],
          description: 'Visual theme preset (default: dark).',
        },
        transition: {
          type: 'string',
          enum: ['none', 'fade', 'push', 'wipe', 'split', 'cover', 'reveal'],
          description: 'Default slide transition across the deck.',
        },
        animation: {
          type: 'string',
          enum: ['none', 'appear', 'fade', 'fly_in', 'wipe'],
          description: 'Default entrance animation for slide elements.',
        },
        slides: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              subtitle: { type: 'string' },
              layout: {
                type: 'string',
                enum: ['title_content', 'two_column', 'section_header'],
              },
              bullets: { type: 'array', items: { type: 'string' } },
              left_bullets: { type: 'array', items: { type: 'string' } },
              right_bullets: { type: 'array', items: { type: 'string' } },
              table: {
                type: 'array',
                items: { type: 'array', items: { type: 'string' } },
              },
              background_color: { type: 'string', description: 'Optional hex color like #1E293B' },
              background_gradient: {
                type: 'object',
                properties: {
                  from: { type: 'string' },
                  to: { type: 'string' },
                  angle: { type: 'number' },
                },
              },
              transition: {
                type: 'string',
                enum: ['none', 'fade', 'push', 'wipe', 'split', 'cover', 'reveal'],
              },
              animation: {
                type: 'string',
                enum: ['none', 'appear', 'fade', 'fly_in', 'wipe'],
              },
              notes: { type: 'string', description: 'Optional speaker notes for this slide.' },
            },
            required: ['title'],
          },
        },
      },
      required: ['title', 'slides'],
    },
  },
];

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function xmlUnescape(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

// --- Minimal ZIP Reader (uses built-in zlib) ---
const MAX_ZIP_ENTRIES = 10_000;
const MAX_ZIP_ENTRY_BYTES = 32 * 1024 * 1024;
const MAX_ZIP_TOTAL_BYTES = 96 * 1024 * 1024;
const MAX_OFFICE_FILE_BYTES = 128 * 1024 * 1024;

function readZipEntries(buf: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  if (buf.length < 22) return entries;
  // Locate End of Central Directory (0x06054b50)
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1 || eocdOffset + 22 > buf.length) return entries;

  const cdCount = Math.min(buf.readUInt16LE(eocdOffset + 10), MAX_ZIP_ENTRIES);
  let cdOffset = buf.readUInt32LE(eocdOffset + 16);
  let totalUncompressed = 0;

  for (let i = 0; i < cdCount && cdOffset + 46 <= buf.length; i++) {
    if (buf.readUInt32LE(cdOffset) !== 0x02014b50) break;
    const flags = buf.readUInt16LE(cdOffset + 8);
    const compMethod = buf.readUInt16LE(cdOffset + 10);
    const compSize = buf.readUInt32LE(cdOffset + 20);
    const uncompSize = buf.readUInt32LE(cdOffset + 24);
    const nameLen = buf.readUInt16LE(cdOffset + 28);
    const extraLen = buf.readUInt16LE(cdOffset + 30);
    const commentLen = buf.readUInt16LE(cdOffset + 32);
    const localOffset = buf.readUInt32LE(cdOffset + 42);
    const nextCd = cdOffset + 46 + nameLen + extraLen + commentLen;
    if (cdOffset + 46 + nameLen > buf.length || nextCd > buf.length) break;
    const name = buf.subarray(cdOffset + 46, cdOffset + 46 + nameLen).toString('utf-8');
    cdOffset = nextCd;

    // Skip encrypted entries and unsupported compression methods (only STORE/DEFLATE)
    if (flags & 0x1) continue;
    if (compMethod !== 0 && compMethod !== 8) continue;
    if (compMethod === 0 && uncompSize > MAX_ZIP_ENTRY_BYTES) continue;
    if (compSize > MAX_ZIP_ENTRY_BYTES) continue;
    if (entries.has(name)) continue;
    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) continue;
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    if (dataStart > buf.length || dataStart + compSize > buf.length) continue;
    const compressed = buf.subarray(dataStart, dataStart + compSize);
    try {
      const data =
        compMethod === 8
          ? zlib.inflateRawSync(compressed, { maxOutputLength: MAX_ZIP_ENTRY_BYTES })
          : compressed;
      if (data.length > MAX_ZIP_ENTRY_BYTES) continue;
      totalUncompressed += data.length;
      if (totalUncompressed > MAX_ZIP_TOTAL_BYTES) break;
      entries.set(name, data);
    } catch {
      // Skip malformed/oversized entry
    }
  }
  return entries;
}

// --- Minimal ZIP Writer (CRC32 + STORE/DEFLATE) ---
function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipBuffer(files: Array<{ name: string; data: Buffer | string }>): Buffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const f of files) {
    const raw = typeof f.data === 'string' ? Buffer.from(f.data, 'utf-8') : f.data;
    const comp = zlib.deflateRawSync(raw);
    const crc = crc32(raw);
    const nameBuf = Buffer.from(f.name, 'utf-8');

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    localParts.push(local, comp);

    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(comp.length, 20);
    cd.writeUInt32LE(raw.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);
    nameBuf.copy(cd, 46);

    cdParts.push(cd);
    offset += local.length + comp.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

export function extractOfficeText(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const stat = fs.statSync(filePath);
  if (stat.size > MAX_OFFICE_FILE_BYTES) {
    throw new Error(
      `Office file is too large (${Math.round(stat.size / (1024 * 1024))} MB; limit ${Math.round(MAX_OFFICE_FILE_BYTES / (1024 * 1024))} MB).`
    );
  }
  const buf = fs.readFileSync(filePath);
  const entries = readZipEntries(buf);

  if (ext === '.docx') {
    const docXml = entries.get('word/document.xml')?.toString('utf-8') || '';
    const paragraphs = [...docXml.matchAll(/<w:p[\s>][\s\S]*?<\/w:p>/g)].map((m) => {
      const texts = [...m[0].matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map((t) => xmlUnescape(t[1]));
      return texts.join('');
    });
    return paragraphs.filter((p) => p.trim()).join('\n\n').slice(0, 180_000) || '(empty document)';
  }

  if (ext === '.xlsx') {
    const sharedXml = entries.get('xl/sharedStrings.xml')?.toString('utf-8') || '';
    const sharedStrings = [...sharedXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) =>
      [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => xmlUnescape(t[1])).join('')
    );
    const sheetKeys = [...entries.keys()]
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    const out: string[] = [];
    for (const sk of sheetKeys) {
      const sXml = entries.get(sk)?.toString('utf-8') || '';
      const rows = [...sXml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((r) => {
        const cells = [...r[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)].map((c) => {
          const attrs = c[1];
          const body = c[2];
          const typeMatch = /\bt="([^"]+)"/.exec(attrs);
          const cellType = typeMatch?.[1];
          if (cellType === 'inlineStr') {
            const t = /<t[^>]*>([\s\S]*?)<\/t>/.exec(body);
            return t ? xmlUnescape(t[1]) : '';
          }
          const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1] || '';
          if (cellType === 's') {
            return sharedStrings[Number(v)] ?? v;
          }
          return xmlUnescape(v);
        });
        return cells.join('\t');
      });
      out.push(`### ${path.basename(sk, '.xml')}\n${rows.join('\n')}`);
    }
    return out.join('\n\n').slice(0, 180_000) || '(empty workbook)';
  }

  if (ext === '.pptx') {
    const slideKeys = [...entries.keys()]
      .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const out = slideKeys.map((sk, idx) => {
      const sXml = entries.get(sk)?.toString('utf-8') || '';
      const paras = [...sXml.matchAll(/<a:p[\s>][\s\S]*?<\/a:p>/g)]
        .map((p) => [...p[0].matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)].map((t) => xmlUnescape(t[1])).join(''))
        .filter((line) => line.trim());
      return `### Slide ${idx + 1}\n${paras.join('\n')}`;
    });
    return out.join('\n\n').slice(0, 180_000) || '(empty presentation)';
  }

  return 'Unsupported Office file format.';
}

function resolveOutputPath(rawPath: unknown, defaultExt: string, fallbackBase: string): string {
  const docsDir = app.getPath('documents');
  const raw = typeof rawPath === 'string' && rawPath.trim() ? rawPath.trim() : `${fallbackBase}-${Date.now()}${defaultExt}`;
  const full = path.isAbsolute(raw) ? raw : path.join(docsDir, raw);
  const withExt = full.toLowerCase().endsWith(defaultExt) ? full : `${full}${defaultExt}`;
  fs.mkdirSync(path.dirname(withExt), { recursive: true });
  return withExt;
}

function colLetters(colIdx: number): string {
  let n = colIdx + 1;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export async function runBuiltinOfficeTool(
  toolName: string,
  args: Record<string, unknown>
): Promise<{ result: string; isError: boolean }> {
  try {
    if (toolName === 'read_office_document') {
      const filePath = String(args.file_path || '').trim();
      if (!filePath || !fs.existsSync(filePath)) {
        return { result: `Office file not found: "${filePath}"`, isError: true };
      }
      return { result: extractOfficeText(filePath), isError: false };
    }

    if (toolName === 'create_word_doc') {
      const outPath = resolveOutputPath(args.output_path, '.docx', 'document');
      const title = typeof args.title === 'string' ? args.title.trim() : '';
      const sections = Array.isArray(args.sections) ? (args.sections as Array<Record<string, unknown>>) : [];

      const bodyParts: string[] = [];
      if (title) {
        bodyParts.push(
          `<w:p><w:r><w:rPr><w:b/><w:sz w:val="36"/></w:rPr><w:t>${xmlEscape(title)}</w:t></w:r></w:p>`
        );
      }
      for (const sec of sections) {
        if (typeof sec.heading === 'string' && sec.heading.trim()) {
          bodyParts.push(
            `<w:p><w:r><w:rPr><w:b/><w:sz w:val="28"/></w:rPr><w:t>${xmlEscape(sec.heading.trim())}</w:t></w:r></w:p>`
          );
        }
        if (Array.isArray(sec.paragraphs)) {
          for (const p of sec.paragraphs) {
            bodyParts.push(`<w:p><w:r><w:t xml:space="preserve">${xmlEscape(String(p))}</w:t></w:r></w:p>`);
          }
        }
        if (Array.isArray(sec.bullets)) {
          for (const b of sec.bullets) {
            bodyParts.push(`<w:p><w:r><w:t xml:space="preserve">• ${xmlEscape(String(b))}</w:t></w:r></w:p>`);
          }
        }
        if (Array.isArray(sec.table) && sec.table.length > 0) {
          const rowsXml = (sec.table as unknown[][])
            .map((row) => {
              const cellsXml = (Array.isArray(row) ? row : [row])
                .map(
                  (cell) =>
                    `<w:tc><w:p><w:r><w:t xml:space="preserve">${xmlEscape(String(cell ?? ''))}</w:t></w:r></w:p></w:tc>`
                )
                .join('');
              return `<w:tr>${cellsXml}</w:tr>`;
            })
            .join('');
          bodyParts.push(
            `<w:tbl><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/><w:left w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/><w:right w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/></w:tblBorders></w:tblPr>${rowsXml}</w:tbl>`
          );
        }
      }

      const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${bodyParts.join('')}<w:sectPr/></w:body>
</w:document>`;

      const zip = buildZipBuffer([
        {
          name: '[Content_Types].xml',
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
        },
        {
          name: '_rels/.rels',
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
        },
        { name: 'word/document.xml', data: documentXml },
      ]);
      fs.writeFileSync(outPath, zip);
      return { result: `Created Word document: ${outPath}`, isError: false };
    }

    if (toolName === 'create_excel_workbook') {
      const outPath = resolveOutputPath(args.output_path, '.xlsx', 'workbook');
      const sheets = Array.isArray(args.sheets)
        ? (args.sheets as Array<{ name?: string; rows?: unknown[][] }>)
        : [];
      if (!sheets.length) return { result: 'At least one sheet is required.', isError: true };

      const files: Array<{ name: string; data: string }> = [];
      const contentTypeOverrides: string[] = [];
      const workbookRels: string[] = [];
      const workbookSheets: string[] = [];

      sheets.forEach((sheet, sIdx) => {
        const num = sIdx + 1;
        const rawSheetName = String(sheet.name || `Sheet${num}`)
          .replace(/[:\\/?*\[\]]/g, ' ')
          .trim()
          .slice(0, 31);
        const safeName = xmlEscape(rawSheetName || `Sheet${num}`);
        const rows = Array.isArray(sheet.rows) ? sheet.rows : [];
        const rowsXml = rows
          .map((row, rIdx) => {
            const rNum = rIdx + 1;
            const cellsXml = (Array.isArray(row) ? row : [row])
              .map((val, cIdx) => {
                const ref = `${colLetters(cIdx)}${rNum}`;
                if (typeof val === 'number' && Number.isFinite(val)) {
                  return `<c r="${ref}"><v>${val}</v></c>`;
                }
                return `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(String(val ?? ''))}</t></is></c>`;
              })
              .join('');
            return `<row r="${rNum}">${cellsXml}</row>`;
          })
          .join('');

        files.push({
          name: `xl/worksheets/sheet${num}.xml`,
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowsXml}</sheetData>
</worksheet>`,
        });
        contentTypeOverrides.push(
          `<Override PartName="/xl/worksheets/sheet${num}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
        );
        workbookRels.push(
          `<Relationship Id="rId${num}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${num}.xml"/>`
        );
        workbookSheets.push(`<sheet name="${safeName}" sheetId="${num}" r:id="rId${num}"/>`);
      });

      files.push(
        {
          name: '[Content_Types].xml',
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  ${contentTypeOverrides.join('')}
</Types>`,
        },
        {
          name: '_rels/.rels',
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
        },
        {
          name: 'xl/_rels/workbook.xml.rels',
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${workbookRels.join('')}
</Relationships>`,
        },
        {
          name: 'xl/workbook.xml',
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${workbookSheets.join('')}</sheets>
</workbook>`,
        }
      );

      fs.writeFileSync(outPath, buildZipBuffer(files));
      return { result: `Created Excel workbook (${sheets.length} sheet(s)): ${outPath}`, isError: false };
    }

    if (toolName === 'create_powerpoint_deck') {
      const outPath = resolveOutputPath(args.output_path, '.pptx', 'presentation');
      const deckTitle = String(args.title || 'Presentation');
      const deckSubtitle = typeof args.subtitle === 'string' ? args.subtitle : '';
      const themeName = typeof args.theme === 'string' ? args.theme : 'dark';
      const defaultTransition = typeof args.transition === 'string' ? args.transition : 'fade';
      const defaultAnimation = typeof args.animation === 'string' ? args.animation : 'fade';

      const themes: Record<string, { bg: string; title: string; body: string; accent: string; muted: string }> = {
        dark: { bg: '141413', title: 'FFFFFF', body: 'E4E4E0', accent: 'D97757', muted: '9CA3AF' },
        light: { bg: 'FFFFFF', title: '141413', body: '374151', accent: '2563EB', muted: '6B7280' },
        ocean: { bg: '0B192C', title: 'F8FAFC', body: 'CBD5E1', accent: '38BDF8', muted: '94A3B8' },
        corporate: { bg: 'F8FAFC', title: '0F172A', body: '334155', accent: '0F766E', muted: '64748B' },
        sunset: { bg: '1E1024', title: 'FFF7ED', body: 'FED7AA', accent: 'F97316', muted: 'FDBA74' },
      };
      const pal = themes[themeName] || themes.dark;
      const cleanHex = (c: unknown, fallback: string) => {
        const s = typeof c === 'string' ? c.replace(/^#/, '').trim().toUpperCase() : '';
        return /^[0-9A-F]{6}$/.test(s) ? s : fallback;
      };

      const buildTransitionXml = (tr: string) => {
        if (!tr || tr === 'none') return '';
        const map: Record<string, string> = {
          fade: '<p:fade/>',
          push: '<p:push dir="r"/>',
          wipe: '<p:wipe dir="r"/>',
          split: '<p:split orient="horz" dir="out"/>',
          cover: '<p:cover dir="l"/>',
          reveal: '<p:reveal dir="r"/>',
        };
        const tag = map[tr] || '<p:fade/>';
        return `<p:transition spd="med">${tag}</p:transition>`;
      };

      const buildAnimationXml = (anim: string, targetSpIds: string[]) => {
        if (!anim || anim === 'none' || !targetSpIds.length) return '';
        const presetMap: Record<string, { id: number; subtype: number; filter?: string }> = {
          appear: { id: 1, subtype: 0 },
          fade: { id: 10, subtype: 0, filter: 'fade' },
          fly_in: { id: 2, subtype: 4, filter: 'wipe(down)' },
          wipe: { id: 22, subtype: 4, filter: 'wipe(right)' },
        };
        const p = presetMap[anim] || presetMap.fade;
        let cid = 3;
        const nodes = targetSpIds
          .map((spId, idx) => {
            const cOuter = cid++;
            const cMid = cid++;
            const cEff = cid++;
            const cSet = cid++;
            const cAnim = p.filter ? cid++ : 0;
            const nodeType = 'clickEffect';
            const animEffectXml = p.filter
              ? `<p:animEffect transition="in" filter="${p.filter}"><p:cBhvr><p:cTn id="${cAnim}" dur="500"/><p:tgtEl><p:spTgt spid="${spId}"/></p:tgtEl></p:cBhvr></p:animEffect>`
              : '';
            return `<p:par><p:cTn id="${cOuter}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${cMid}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${cEff}" presetID="${p.id}" presetClass="entr" presetSubtype="${p.subtype}" fill="hold" grpId="0" nodeType="${nodeType}"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:set><p:cBhvr><p:cTn id="${cSet}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="${spId}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>${animEffectXml}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`;
          })
          .join('');
        const bldXml = targetSpIds
          .map((spId) => `<p:bldP spid="${spId}" grpId="0"/>`)
          .join('');
        return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${nodes}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst><p:bldLst>${bldXml}</p:bldLst></p:timing>`;
      };

      type SlideInput = {
        title?: string;
        subtitle?: string;
        layout?: string;
        bullets?: string[];
        left_bullets?: string[];
        right_bullets?: string[];
        table?: unknown[][];
        background_color?: string;
        background_gradient?: { from?: string; to?: string; angle?: number };
        transition?: string;
        animation?: string;
        notes?: string;
      };

      const rawSlides = Array.isArray(args.slides) ? (args.slides as SlideInput[]) : [];
      const allSlides: Array<SlideInput & { isTitleSlide?: boolean }> = [
        {
          title: deckTitle,
          subtitle: deckSubtitle,
          bullets: deckSubtitle ? [deckSubtitle] : [],
          layout: 'title',
          isTitleSlide: true,
        },
        ...rawSlides,
      ];

      const files: Array<{ name: string; data: string }> = [
        {
          name: '_rels/.rels',
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`,
        },
        {
          name: 'docProps/core.xml',
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>${xmlEscape(deckTitle)}</dc:title>
  <dc:creator>Vesper</dc:creator>
</cp:coreProperties>`,
        },
        {
          name: 'docProps/app.xml',
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
  <Application>Vesper Presentation Engine</Application>
  <Slides>${allSlides.length}</Slides>
</Properties>`,
        },
        {
          name: 'ppt/theme/theme1.xml',
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Vesper Theme">
  <a:themeElements>
    <a:clrScheme name="Vesper">
      <a:dk1><a:srgbClr val="${pal.title}"/></a:dk1>
      <a:lt1><a:srgbClr val="${pal.bg}"/></a:lt1>
      <a:dk2><a:srgbClr val="${pal.body}"/></a:dk2>
      <a:lt2><a:srgbClr val="${pal.muted}"/></a:lt2>
      <a:accent1><a:srgbClr val="${pal.accent}"/></a:accent1>
      <a:accent2><a:srgbClr val="3B82F6"/></a:accent2>
      <a:accent3><a:srgbClr val="10B981"/></a:accent3>
      <a:accent4><a:srgbClr val="F59E0B"/></a:accent4>
      <a:accent5><a:srgbClr val="8B5CF6"/></a:accent5>
      <a:accent6><a:srgbClr val="EC4899"/></a:accent6>
      <a:hlink><a:srgbClr val="3B82F6"/></a:hlink>
      <a:folHlink><a:srgbClr val="8B5CF6"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="Vesper Fonts">
      <a:majorFont><a:latin typeface="Segoe UI"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>
      <a:minorFont><a:latin typeface="Segoe UI"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="Office">
      <a:fillStyleLst>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
      </a:fillStyleLst>
      <a:lnStyleLst>
        <a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>
        <a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>
        <a:ln w="28575"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>
      </a:lnStyleLst>
      <a:effectStyleLst>
        <a:effectStyle><a:effectLst/></a:effectStyle>
        <a:effectStyle><a:effectLst/></a:effectStyle>
        <a:effectStyle><a:effectLst/></a:effectStyle>
      </a:effectStyleLst>
      <a:bgFillStyleLst>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
      </a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>`,
        },
        {
          name: 'ppt/tableStyles.xml',
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`,
        },
        {
          name: 'ppt/slideLayouts/slideLayout1.xml',
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`,
        },
        {
          name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`,
        },
        {
          name: 'ppt/slideMasters/slideMaster1.xml',
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
  <p:txStyles/>
</p:sldMaster>`,
        },
        {
          name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels',
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`,
        },
      ];

      const slideOverrides: string[] = [];
      const presRels: string[] = [
        `<Relationship Id="rIdMaster" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>`,
        `<Relationship Id="rIdTblStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/tableStyles" Target="tableStyles.xml"/>`,
      ];
      const sldIdLst: string[] = [];

      const renderBulletParas = (items: string[], fontSize = 2000) =>
        items
          .map(
            (b) =>
              `<a:p><a:pPr marL="285750" indent="-285750"/><a:r><a:rPr lang="en-US" sz="${fontSize}"><a:solidFill><a:srgbClr val="${pal.body}"/></a:solidFill></a:rPr><a:t>• ${xmlEscape(String(b))}</a:t></a:r></a:p>`
          )
          .join('');

      allSlides.forEach((sl, idx) => {
        const num = idx + 1;
        const layout = sl.isTitleSlide ? 'title' : sl.layout || 'title_content';
        const tr = sl.transition || defaultTransition;
        const anim = sl.animation || defaultAnimation;

        // Background XML (solid or gradient)
        let bgXml = `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${cleanHex(sl.background_color, pal.bg)}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`;
        if (sl.background_gradient?.from && sl.background_gradient?.to) {
          const fromHex = cleanHex(sl.background_gradient.from, pal.bg);
          const toHex = cleanHex(sl.background_gradient.to, pal.accent);
          const rawAngle = Number(sl.background_gradient.angle ?? 135);
          const normalizedAngle = Number.isFinite(rawAngle) ? ((rawAngle % 360) + 360) % 360 : 135;
          const ang = Math.round(normalizedAngle * 60000);
          bgXml = `<p:bg><p:bgPr><a:gradFill flip="none" rotWithShape="1"><a:gsLst><a:gs pos="0"><a:srgbClr val="${fromHex}"/></a:gs><a:gs pos="100000"><a:srgbClr val="${toHex}"/></a:gs></a:gsLst><a:lin ang="${ang}" scaled="1"/></a:gradFill><a:effectLst/></p:bgPr></p:bg>`;
        }

        const shapes: string[] = [];
        const animTargets: string[] = [];

        // Accent bar
        shapes.push(`<p:sp><p:nvSpPr><p:cNvPr id="10" name="AccentBar"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${layout === 'title' || layout === 'section_header' ? 4876800 : 822960}" y="${layout === 'title' || layout === 'section_header' ? 2050000 : 420000}"/><a:ext cx="${layout === 'title' || layout === 'section_header' ? 2438400 : 1200000}" cy="76200"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${pal.accent}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`);

        // Title shape (spid=2)
        const titleY = layout === 'title' || layout === 'section_header' ? 2350000 : 620000;
        const titleSz = layout === 'title' ? 4400 : layout === 'section_header' ? 3800 : 2800;
        const align = layout === 'title' || layout === 'section_header' ? ' algn="ctr"' : '';
        shapes.push(`<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="822960" y="${titleY}"/><a:ext cx="10546080" cy="950000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr wrap="square"/><a:lstStyle/><a:p><a:pPr${align}/><a:r><a:rPr lang="en-US" sz="${titleSz}" b="1"><a:solidFill><a:srgbClr val="${pal.title}"/></a:solidFill></a:rPr><a:t>${xmlEscape(String(sl.title || ''))}</a:t></a:r></a:p></p:txBody></p:sp>`);
        animTargets.push('2');

        if (layout === 'two_column') {
          const leftParas = renderBulletParas(Array.isArray(sl.left_bullets) ? sl.left_bullets.map(String) : [], 1900);
          const rightParas = renderBulletParas(Array.isArray(sl.right_bullets) ? sl.right_bullets.map(String) : [], 1900);
          shapes.push(`<p:sp><p:nvSpPr><p:cNvPr id="3" name="LeftCol"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="822960" y="1750000"/><a:ext cx="5050000" cy="4400000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>${leftParas || '<a:p/>'}</p:txBody></p:sp>`);
          shapes.push(`<p:sp><p:nvSpPr><p:cNvPr id="4" name="RightCol"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="6319040" y="1750000"/><a:ext cx="5050000" cy="4400000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>${rightParas || '<a:p/>'}</p:txBody></p:sp>`);
          animTargets.push('3', '4');
        } else {
          const bullets = Array.isArray(sl.bullets) ? sl.bullets.map(String) : [];
          const sub = sl.subtitle ? [sl.subtitle] : [];
          const bodyItems = layout === 'title' ? (sub.length ? sub : bullets) : bullets;
          if (bodyItems.length > 0) {
            const bodyY = layout === 'title' ? 3550000 : 1750000;
            const bodyParas =
              layout === 'title'
                ? bodyItems
                    .map(
                      (b) =>
                        `<a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="2200"><a:solidFill><a:srgbClr val="${pal.muted}"/></a:solidFill></a:rPr><a:t>${xmlEscape(b)}</a:t></a:r></a:p>`
                    )
                    .join('')
                : renderBulletParas(bodyItems, 2000);
            shapes.push(`<p:sp><p:nvSpPr><p:cNvPr id="3" name="Body"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="822960" y="${bodyY}"/><a:ext cx="10546080" cy="4400000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>${bodyParas}</p:txBody></p:sp>`);
            animTargets.push('3');
          }
        }

        // Optional slide table
        if (Array.isArray(sl.table) && sl.table.length > 0) {
          const rows = sl.table as unknown[][];
          const colCount = Math.max(1, ...rows.map((r) => (Array.isArray(r) ? r.length : 1)));
          const colW = Math.floor(10546080 / colCount);
          const gridCols = Array.from({ length: colCount }, () => `<a:gridCol w="${colW}"/>`).join('');
          const trXml = rows
            .map((row, rIdx) => {
              const cells = Array.from({ length: colCount }, (_, cIdx) => {
                const val = Array.isArray(row) ? row[cIdx] : cIdx === 0 ? row : '';
                const cellBg = rIdx === 0 ? pal.accent : pal.bg;
                const cellFg = rIdx === 0 ? 'FFFFFF' : pal.body;
                return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1500" b="${rIdx === 0 ? 1 : 0}"><a:solidFill><a:srgbClr val="${cellFg}"/></a:solidFill></a:rPr><a:t>${xmlEscape(String(val ?? ''))}</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="${cellBg}"/></a:solidFill></a:tcPr></a:tc>`;
              }).join('');
              return `<a:tr h="450000">${cells}</a:tr>`;
            })
            .join('');
          shapes.push(`<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="5" name="Table"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="822960" y="3800000"/><a:ext cx="10546080" cy="2400000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>${gridCols}</a:tblGrid>${trXml}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`);
          animTargets.push('5');
        }

        const slideRels: string[] = [
          `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`,
        ];

        if (sl.notes && sl.notes.trim()) {
          files.push({
            name: `ppt/notesSlides/notesSlide${num}.xml`,
            data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>${xmlEscape(sl.notes.trim())}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld>
</p:notes>`,
          });
          files.push({
            name: `ppt/notesSlides/_rels/notesSlide${num}.xml.rels`,
            data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide${num}.xml"/>
</Relationships>`,
          });
          slideRels.push(
            `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${num}.xml"/>`
          );
          slideOverrides.push(
            `<Override PartName="/ppt/notesSlides/notesSlide${num}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`
          );
        }

        files.push({
          name: `ppt/slides/slide${num}.xml`,
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>${bgXml}<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapes.join('')}</p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
  ${buildTransitionXml(tr)}
  ${buildAnimationXml(anim, animTargets)}
</p:sld>`,
        });
        files.push({
          name: `ppt/slides/_rels/slide${num}.xml.rels`,
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${slideRels.join('')}
</Relationships>`,
        });
        slideOverrides.push(
          `<Override PartName="/ppt/slides/slide${num}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
        );
        presRels.push(
          `<Relationship Id="rIdSlide${num}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${num}.xml"/>`
        );
        sldIdLst.push(`<p:sldId id="${255 + num}" r:id="rIdSlide${num}"/>`);
      });

      files.push(
        {
          name: '[Content_Types].xml',
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  <Override PartName="/ppt/tableStyles.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  ${slideOverrides.join('')}
</Types>`,
        },
        {
          name: 'ppt/_rels/presentation.xml.rels',
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${presRels.join('')}
</Relationships>`,
        },
        {
          name: 'ppt/presentation.xml',
          data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst>
  <p:sldIdLst>${sldIdLst.join('')}</p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000" type="screen16x9"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`,
        }
      );

      fs.writeFileSync(outPath, buildZipBuffer(files));
      return {
        result: `Created PowerPoint deck (${allSlides.length} slides, theme=${themeName}, transition=${defaultTransition}, animation=${defaultAnimation}): ${outPath}`,
        isError: false,
      };
    }

    return { result: `Unknown office tool "${toolName}"`, isError: true };
  } catch (err) {
    return {
      result: `Office tool error: ${err instanceof Error ? err.message : String(err)}`,
      isError: true,
    };
  }
}
