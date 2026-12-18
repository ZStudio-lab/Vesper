import { promises as dnsPromises } from 'dns';
import net from 'net';
import { McpToolInfo, WebCitation } from '../../shared/types';

export const BUILTIN_WEB_SERVER = 'vesper-web';

export const WEB_SEARCH_TOOLS: McpToolInfo[] = [
  {
    serverName: BUILTIN_WEB_SERVER,
    name: 'web_search',
    description:
      'Search the live web for current events, news, documentation, packages, pricing, papers, and facts. Returns ranked results with titles, URLs, dates, and snippets.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Focused search query string' },
        timeRange: {
          type: 'string',
          enum: ['any', 'day', 'week', 'month', 'year'],
          description: 'Optional recency filter (use "day" or "week" for breaking news/latest releases)',
        },
        topic: {
          type: 'string',
          enum: ['general', 'news', 'docs'],
          description: 'Optional search focus ("news" prioritizes recent journalism, "docs" prioritizes technical docs)',
        },
        maxResults: {
          type: 'number',
          description: 'Number of results to return (default 8, max 12)',
        },
      },
      required: ['query'],
    },
  },
  {
    serverName: BUILTIN_WEB_SERVER,
    name: 'fetch_webpage',
    description:
      'Fetch any URL (HTML page, docs, news article, Markdown, or JSON API) and return clean readable text/Markdown with links preserved. Supports startChar pagination for long pages.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'HTTP or HTTPS URL to fetch' },
        startChar: {
          type: 'number',
          description: 'Optional character offset for reading further sections of a long page (default 0)',
        },
      },
      required: ['url'],
    },
  },
];

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_, n) => {
      const cp = Number(n);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    });
}

function cleanInlineText(str: string): string {
  return decodeHtmlEntities(str.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function unwrapDuckDuckGoUrl(href: string): string {
  try {
    if (href.startsWith('//')) href = `https:${href}`;
    const u = new URL(href, 'https://duckduckgo.com');
    const uddg = u.searchParams.get('uddg');
    return uddg ? decodeURIComponent(uddg) : u.toString();
  } catch {
    return href;
  }
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  );
}

function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.toLowerCase();
  if (net.isIP(ip) === 4) return isPrivateOrReservedIpv4(ip);
  if (net.isIP(ip) === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice('::ffff:'.length);
      if (net.isIP(mapped) === 4) return isPrivateOrReservedIpv4(mapped);
    }
    return /^(fc|fd|fe80|ff)/i.test(ip);
  }
  return false;
}

function isBlockedHostname(rawHost: string): boolean {
  const host = rawHost.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (net.isIP(host)) return isPrivateOrReservedIp(host);
  return false;
}

async function assertSafePublicHttpUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are allowed.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (isBlockedHostname(host)) {
    throw new Error('Requests to local or private network addresses are blocked.');
  }
  if (!net.isIP(host)) {
    let addresses: Array<{ address: string }>;
    try {
      addresses = await dnsPromises.lookup(host, { all: true, verbatim: true });
    } catch {
      throw new Error('Could not resolve hostname.');
    }
    if (!addresses.length) throw new Error('Could not resolve hostname.');
    if (addresses.some((entry) => isPrivateOrReservedIp(entry.address))) {
      throw new Error('Requests to local or private network addresses are blocked.');
    }
  }
  return parsed;
}

async function fetchTextWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 12_000
): Promise<{ response: Response; text: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      ...init,
      signal: controller.signal,
    });
    const text = await response.text();
    return { response, text };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPublicPage(
  rawUrl: string,
  timeoutMs = 15_000
): Promise<{ res: Response; text: string; finalUrl: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let currentUrl = rawUrl;
    for (let hop = 0; hop <= 5; hop++) {
      const safeUrl = await assertSafePublicHttpUrl(currentUrl);
      currentUrl = safeUrl.toString();
      const res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'text/html,application/xhtml+xml,application/json,text/plain,*/*',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) {
          const text = await res.text();
          return { res, text, finalUrl: currentUrl };
        }
        if (hop === 5) throw new Error('Too many redirects.');
        try {
          await res.body?.cancel();
        } catch {
          // ignore redirect body cancel errors
        }
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }
      const text = await res.text();
      return { res, text, finalUrl: currentUrl };
    }
    throw new Error('Too many redirects.');
  } finally {
    clearTimeout(timer);
  }
}

async function searchDuckDuckGoHtml(
  query: string,
  timeRange: string,
  limit: number
): Promise<WebCitation[]> {
  const dfMap: Record<string, string> = { day: 'd', week: 'w', month: 'm', year: 'y' };
  const dfParam = dfMap[timeRange] ? `&df=${dfMap[timeRange]}` : '';
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}${dfParam}`;

  const { response: res, text: html } = await fetchTextWithTimeout(url, {
    headers: {
      'User-Agent': BROWSER_UA,
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (!res.ok) return [];
  if (/anomaly-modal|challenge-form|bot detection/i.test(html)) return [];

  const citations: WebCitation[] = [];
  const blocks = html.split(/class="result\s+results_links/i).slice(1, limit + 4);
  for (const blk of blocks) {
    const linkMatch = /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(blk);
    if (!linkMatch) continue;
    const resolved = unwrapDuckDuckGoUrl(decodeHtmlEntities(linkMatch[1]));
    if (!/^https?:\/\//i.test(resolved) || /duckduckgo\.com\/y\.js/i.test(resolved)) continue;
    const title = cleanInlineText(linkMatch[2]);
    const snippetMatch =
      /class="result__snippet"[^>]*>([\s\S]*?)<\/a>|class="result__snippet"[^>]*>([\s\S]*?)<\/div>/i.exec(
        blk
      );
    const snippet = snippetMatch ? cleanInlineText(snippetMatch[1] || snippetMatch[2] || '') : '';
    if (title) citations.push({ title, url: resolved, snippet });
    if (citations.length >= limit) break;
  }
  return citations;
}

async function searchBingRss(query: string, limit: number): Promise<WebCitation[]> {
  const url = `https://www.bing.com/search?format=rss&q=${encodeURIComponent(query)}`;
  const { response: res, text: xml } = await fetchTextWithTimeout(url, {
    headers: {
      'User-Agent': BROWSER_UA,
      Accept: 'application/rss+xml,application/xml,text/xml',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (!res.ok) return [];
  const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
  const citations: WebCitation[] = [];

  for (const item of items) {
    const title = cleanInlineText((/<title>([\s\S]*?)<\/title>/i.exec(item) || [])[1] || '');
    const link = decodeHtmlEntities((/<link>([\s\S]*?)<\/link>/i.exec(item) || [])[1] || '').trim();
    const desc = cleanInlineText(
      (/<description>([\s\S]*?)<\/description>/i.exec(item) || [])[1] || ''
    );
    const pubDate = cleanInlineText((/<pubDate>([\s\S]*?)<\/pubDate>/i.exec(item) || [])[1] || '');
    if (title && /^https?:\/\//i.test(link)) {
      citations.push({
        title,
        url: link,
        snippet: pubDate ? `[${pubDate}] ${desc}` : desc,
      });
    }
    if (citations.length >= limit) break;
  }
  return citations;
}

async function searchDuckDuckGoLite(query: string, limit: number): Promise<WebCitation[]> {
  const url = `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`;
  const { response: res, text: html } = await fetchTextWithTimeout(url, {
    headers: {
      'User-Agent': BROWSER_UA,
      Accept: 'text/html',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (!res.ok) return [];
  const citations: WebCitation[] = [];

  const linkRegex = /<a[^>]*class=['"]result-link['"][^>]*href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRegex = /<td[^>]*class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/gi;
  const links: Array<{ url: string; title: string }> = [];
  const snippets: string[] = [];

  let m: RegExpExecArray | null;
  while ((m = linkRegex.exec(html)) !== null) {
    const resolved = unwrapDuckDuckGoUrl(decodeHtmlEntities(m[1]));
    const title = cleanInlineText(m[2]);
    if (title && /^https?:\/\//i.test(resolved)) links.push({ url: resolved, title });
  }
  while ((m = snippetRegex.exec(html)) !== null) {
    snippets.push(cleanInlineText(m[1]));
  }

  for (let i = 0; i < Math.min(links.length, limit); i++) {
    citations.push({
      title: links[i].title,
      url: links[i].url,
      snippet: snippets[i] || '',
    });
  }
  return citations;
}

async function searchWikipediaFallback(query: string, limit: number): Promise<WebCitation[]> {
  const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query
  )}&srlimit=${Math.min(limit, 6)}&format=json&origin=*`;
  const { response: res, text } = await fetchTextWithTimeout(url, {
    headers: { 'User-Agent': BROWSER_UA },
  });
  if (!res.ok) return [];
  const data = JSON.parse(text) as {
    query?: { search?: Array<{ title: string; snippet: string }> };
  };
  return (data.query?.search || []).map((item) => ({
    title: `${item.title} — Wikipedia`,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/\s+/g, '_'))}`,
    snippet: cleanInlineText(item.snippet),
  }));
}

function mergeDedupeCitations(lists: WebCitation[][], limit: number): WebCitation[] {
  const seen = new Set<string>();
  const out: WebCitation[] = [];
  for (const list of lists) {
    for (const item of list) {
      let key = item.url;
      try {
        const u = new URL(item.url);
        u.hash = '';
        key = `${u.hostname}${u.pathname}${u.search}`.replace(/\/$/, '').toLowerCase();
      } catch {
        // fallback raw
      }
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

function htmlToStructuredMarkdown(rawHtml: string, baseUrl: string): { title: string; markdown: string } {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(rawHtml);
  const title = titleMatch ? cleanInlineText(titleMatch[1]) : baseUrl;

  const metaDesc =
    /<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["']/i.exec(rawHtml)?.[1] || '';

  // Prefer <main> or <article> when substantial to avoid header/nav boilerplate
  const mainMatch =
    /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(rawHtml) ||
    /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(rawHtml);
  let body = mainMatch && mainMatch[1].length > 500 ? mainMatch[1] : rawHtml;

  body = body
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<(?:nav|footer|aside)\b[\s\S]*?<\/(?:nav|footer|aside)>/gi, ' ');

  // Preserve code blocks before stripping inline tags
  body = body.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, inner) => {
    const code = decodeHtmlEntities(String(inner).replace(/<[^>]+>/g, '')).trim();
    return `\n\n\`\`\`\n${code}\n\`\`\`\n\n`;
  });

  // Preserve links as Markdown [text](url)
  body = body.replace(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, text) => {
    const label = cleanInlineText(String(text));
    if (!label) return '';
    try {
      const resolved = new URL(decodeHtmlEntities(String(href)), baseUrl).toString();
      if (/^https?:\/\//i.test(resolved)) return `[${label}](${resolved})`;
    } catch {
      // ignore invalid relative url
    }
    return label;
  });

  body = body
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_, t) => `\n\n# ${cleanInlineText(String(t))}\n\n`)
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_, t) => `\n\n## ${cleanInlineText(String(t))}\n\n`)
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_, t) => `\n\n### ${cleanInlineText(String(t))}\n\n`)
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, t) => `\n- ${cleanInlineText(String(t))}`)
    .replace(/<\/(?:p|div|section|tr|blockquote)>/gi, '\n')
    .replace(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi, (_, t) => `${cleanInlineText(String(t))} | `)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const cleaned = decodeHtmlEntities(body)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const header = metaDesc ? `${cleanInlineText(metaDesc)}\n\n` : '';
  return { title, markdown: `${header}${cleaned}` };
}

export async function runBuiltinWebTool(
  toolName: string,
  args: Record<string, unknown>
): Promise<{ result: string; isError: boolean; citations: WebCitation[] }> {
  if (toolName === 'web_search') {
    const rawQuery = String(args.query || '').trim();
    if (!rawQuery) {
      return { result: 'Missing search query.', isError: true, citations: [] };
    }
    const timeRange = String(args.timeRange || 'any').toLowerCase();
    const topic = String(args.topic || 'general').toLowerCase();
    const limit = Math.max(3, Math.min(Number(args.maxResults) || 8, 12));

    const effectiveQuery =
      topic === 'docs' && !/\b(docs|documentation|reference)\b/i.test(rawQuery)
        ? `${rawQuery} documentation`
        : rawQuery;

    try {
      // Query DDG HTML and Bing RSS in parallel for speed & resilience
      const [ddgResults, bingResults] = await Promise.all([
        searchDuckDuckGoHtml(effectiveQuery, timeRange, limit).catch(() => []),
        searchBingRss(effectiveQuery, limit).catch(() => []),
      ]);

      let combined = mergeDedupeCitations([ddgResults, bingResults], limit);

      // Fallback to DDG Lite and Wikipedia if primary search engines returned nothing
      if (combined.length === 0) {
        const [liteResults, wikiResults] = await Promise.all([
          searchDuckDuckGoLite(effectiveQuery, limit).catch(() => []),
          searchWikipediaFallback(rawQuery, 4).catch(() => []),
        ]);
        combined = mergeDedupeCitations([liteResults, wikiResults], limit);
      }

      if (combined.length === 0) {
        return {
          result: `No live web results could be retrieved for "${rawQuery}". Try rephrasing with broader keywords or fetching a direct URL with fetch_webpage.`,
          isError: false,
          citations: [],
        };
      }

      const formatted = combined
        .map(
          (c, i) =>
            `[${i + 1}] ${c.title}\nURL: ${c.url}${c.snippet ? `\n${c.snippet}` : ''}`
        )
        .join('\n\n');

      return {
        result: `Search results for "${rawQuery}" (${combined.length} sources):\n\n${formatted}`,
        isError: false,
        citations: combined,
      };
    } catch (err) {
      return {
        result: `Web search error: ${err instanceof Error ? err.message : String(err)}`,
        isError: true,
        citations: [],
      };
    }
  }

  if (toolName === 'fetch_webpage') {
    let url = String(args.url || '').trim();
    if (!/^https?:\/\//i.test(url)) {
      return {
        result: 'Invalid URL (must start with http:// or https://).',
        isError: true,
        citations: [],
      };
    }
    const startChar = Math.max(0, Number(args.startChar) || 0);
    const maxChars = 14_000;

    // Auto-convert GitHub blob pages into raw text so code/docs read cleanly without HTML chrome
    if (/^https?:\/\/github\.com\/[^/]+\/[^/]+\/blob\//i.test(url)) {
      url = url
        .replace(/^https?:\/\/github\.com\//i, 'https://raw.githubusercontent.com/')
        .replace(/\/blob\//i, '/');
    }

    try {
      const { res, text: raw, finalUrl } = await fetchPublicPage(url);

      if (!res.ok) {
        return {
          result: `Failed to fetch URL (${res.status} ${res.statusText})`,
          isError: true,
          citations: [],
        };
      }

      const contentType = (res.headers.get('content-type') || '').toLowerCase();

      let title = finalUrl;
      let fullText = raw;

      if (contentType.includes('application/json')) {
        try {
          fullText = JSON.stringify(JSON.parse(raw), null, 2);
        } catch {
          fullText = raw;
        }
      } else if (contentType.includes('text/html') || /<html[\s>]/i.test(raw.slice(0, 500))) {
        const parsed = htmlToStructuredMarkdown(raw, finalUrl);
        title = parsed.title;
        fullText = parsed.markdown;
      }

      const totalLen = fullText.length;
      const slice = fullText.slice(startChar, startChar + maxChars);
      const moreNote =
        startChar + maxChars < totalLen
          ? `\n\n... [Showing chars ${startChar}-${startChar + slice.length} of ${totalLen}. Call fetch_webpage with startChar: ${startChar + maxChars} to read more.]`
          : '';

      return {
        result: `Title: ${title}\nURL: ${finalUrl}\n\n${slice}${moreNote}`,
        isError: false,
        citations: [{ title, url: finalUrl }],
      };
    } catch (err) {
      return {
        result: `Fetch error: ${err instanceof Error ? err.message : String(err)}`,
        isError: true,
        citations: [],
      };
    }
  }

  return { result: `Unknown built-in tool: ${toolName}`, isError: true, citations: [] };
}
