import {
  apiStatusDetail,
  apiStatusHint,
  apiStatusTitle,
  htmlToPlainText,
  isGenericHttpErrorText,
} from '../../shared/apiErrors';

export interface CliErrorDisplay {
  title: string;
  detail?: string;
  hint?: string;
}

function rawMessage(input: unknown): string {
  if (typeof input === 'string') return input;
  if (input instanceof Error) return input.message || input.name || 'Unknown error';
  if (input && typeof input === 'object' && 'message' in input) {
    return String((input as { message?: unknown }).message ?? '');
  }
  return String(input ?? '');
}

function cleanDetail(input: string, status?: number): string {
  let detail = String(input ?? '').trim();
  if (!detail) return status ? apiStatusDetail(status) : '';
  if (/<\/?[a-z][^>]*>/i.test(detail)) {
    const plain = htmlToPlainText(detail);
    const meaningful = plain
      .split('\n')
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter((line) => line && !isGenericHttpErrorText(line));
    detail = meaningful.length > 0 ? meaningful.join(' ') : '';
  }
  detail = detail
    .replace(/\s+/g, ' ')
    .replace(/\s*(?:Cloudflare )?Ray ID:\s*\S+.*$/i, '')
    .replace(/\s*(?:performance\s*&\s*security by cloudflare.*)$/i, '')
    .trim();
  if (!detail || isGenericHttpErrorText(detail)) {
    return status ? apiStatusDetail(status) : '';
  }
  if (detail.length > 600) detail = `${detail.slice(0, 599).trimEnd()}…`;
  return detail;
}

export function formatCliError(input: unknown): CliErrorDisplay {
  const raw = rawMessage(input).replace(/\r\n?/g, '\n').trim();
  if (!raw) {
    return { title: 'Something went wrong', detail: 'An unexpected error occurred.' };
  }

  // Legacy provider errors: "API error (504): <html>..."
  const legacy = raw.match(/^API error \((\d{3})\)\s*:?\s*([\s\S]*)$/i);
  if (legacy) {
    const status = Number(legacy[1]);
    const title = `${apiStatusTitle(status)} (${status})`;
    const detail = cleanDetail(legacy[2], status) || apiStatusDetail(status);
    return { title, detail, hint: apiStatusHint(status) };
  }

  // Current provider errors: "Gateway timeout (504): ..."
  const titled = raw.match(/^([^\n:]{2,72}?\((\d{3})\))\s*:\s*([\s\S]*)$/);
  if (titled) {
    const status = Number(titled[2]);
    const title = titled[1].trim();
    const detail = cleanDetail(titled[3], status) || apiStatusDetail(status);
    return { title, detail, hint: apiStatusHint(status) };
  }

  // Any raw HTML error page that did not pass through formatApiError.
  if (/<\/?[a-z][^>]*>/i.test(raw)) {
    const statusMatch = raw.match(/\b([45]\d{2})\b/);
    const status = statusMatch ? Number(statusMatch[1]) : undefined;
    if (status) {
      return {
        title: `${apiStatusTitle(status)} (${status})`,
        detail: apiStatusDetail(status),
        hint: apiStatusHint(status),
      };
    }
    return {
      title: 'Unexpected server response',
      detail: 'The server returned an unreadable error page instead of an API response.',
      hint: 'Try again shortly.',
    };
  }

  if (
    /fetch failed|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ECONNRESET|ETIMEDOUT|socket hang up|network error|failed to fetch|connect timeout/i.test(
      raw
    )
  ) {
    const code = raw.match(/\b(ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ECONNRESET|ETIMEDOUT)\b/)?.[1];
    return {
      title: 'Connection failed',
      detail: code
        ? `Could not reach the provider (${code}). Check your network connection and provider base URL.`
        : 'Could not reach the provider. Check your network connection and provider base URL.',
      hint: 'Verify your connection, then try again.',
    };
  }

  if (/timed out|timeout/i.test(raw) && raw.length < 240) {
    return {
      title: 'Request timed out',
      detail: cleanDetail(raw) || undefined,
      hint: 'Try again, or switch models with /model.',
    };
  }

  if (/^interrupted\.?$/i.test(raw)) {
    return { title: 'Request interrupted', detail: 'Generation was stopped.' };
  }

  const cleaned = cleanDetail(raw) || raw.replace(/\s+/g, ' ').trim();
  const lines = cleaned
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length <= 1) {
    const line = lines[0] || 'An unexpected error occurred.';
    if (line.length <= 110) return { title: line };
    return { title: 'Request failed', detail: line };
  }
  const [first, ...rest] = lines;
  if (first.length <= 110) {
    return { title: first, detail: rest.join(' ') || undefined };
  }
  return { title: 'Request failed', detail: lines.join(' ') };
}

export function formatCliErrorText(input: unknown): string {
  const info = formatCliError(input);
  const parts = [info.title];
  if (info.detail && info.detail !== info.title) parts.push(info.detail);
  const line = parts.join(': ');
  return info.hint ? `${line} (${info.hint})` : line;
}
