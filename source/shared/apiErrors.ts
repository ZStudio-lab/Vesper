const HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '-',
  mdash: '-',
  hellip: '...',
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
};

export function decodeHtmlEntities(input: string): string {
  return String(input ?? '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower in HTML_ENTITIES) return HTML_ENTITIES[lower];
    if (lower.startsWith('#x')) {
      const code = Number.parseInt(lower.slice(2), 16);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return match;
        }
      }
      return match;
    }
    if (lower.startsWith('#')) {
      const code = Number.parseInt(lower.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return match;
        }
      }
    }
    return match;
  });
}

/** Convert an HTML error page into readable plain text without tags or scripts. */
export function htmlToPlainText(raw: string): string {
  let text = String(raw ?? '');
  text = text.replace(/<!--[\s\S]*?-->/g, ' ');
  text = text.replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
  text = text.replace(/<\s*br\s*\/?>/gi, '\n');
  text = text.replace(/<\s*\/\s*(?:p|div|h[1-6]|li|tr|center|section|article|header|footer)\s*>/gi, '\n');
  text = text.replace(/<[^>]*>/g, ' ');
  text = decodeHtmlEntities(text);
  return text
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

export function apiStatusTitle(status: number): string {
  switch (status) {
    case 400:
      return 'Bad request';
    case 401:
      return 'Authentication failed';
    case 402:
      return 'Payment required';
    case 403:
      return 'Access denied';
    case 404:
      return 'Not found';
    case 408:
      return 'Request timed out';
    case 409:
      return 'Request conflict';
    case 413:
      return 'Request too large';
    case 422:
      return 'Unprocessable request';
    case 429:
      return 'Rate limit reached';
    case 500:
      return 'Provider server error';
    case 502:
      return 'Bad gateway';
    case 503:
      return 'Service unavailable';
    case 504:
      return 'Gateway timeout';
    default:
      return status >= 500 ? 'Provider error' : 'API request failed';
  }
}

export function apiStatusDetail(status: number): string {
  switch (status) {
    case 400:
      return 'The provider rejected the request. Check the model name and request options.';
    case 401:
      return 'The API key is missing or invalid.';
    case 402:
      return 'The provider account needs billing or credits to continue.';
    case 403:
      return 'The API key does not have permission to use this model or endpoint.';
    case 404:
      return 'The requested model or endpoint could not be found.';
    case 408:
      return 'The provider did not receive the request in time.';
    case 413:
      return 'The request is too large. Try a smaller prompt or fewer attachments.';
    case 422:
      return 'The provider could not process the request as sent.';
    case 429:
      return 'Too many requests were sent in a short period.';
    case 500:
      return 'The provider encountered an internal error.';
    case 502:
      return "The provider's upstream server returned an invalid response.";
    case 503:
      return 'The provider is temporarily unavailable or overloaded.';
    case 504:
      return "The provider's gateway did not receive a timely response.";
    default:
      return `The provider returned an unexpected HTTP ${status} error.`;
  }
}

export function apiStatusHint(status: number): string {
  switch (status) {
    case 400:
      return 'Check the model name and try again.';
    case 401:
      return 'Check your API key with /key or switch providers with /provider.';
    case 402:
      return 'Check your provider account credits and billing settings.';
    case 403:
      return 'Check that this key has access to the selected model.';
    case 404:
      return 'Check the model name and the provider base URL.';
    case 408:
    case 504:
      return 'Try again shortly, or switch models with /model.';
    case 413:
      return 'Shorten the prompt or remove attachments, then try again.';
    case 429:
      return 'Wait a moment, then retry or switch models.';
    case 500:
    case 502:
    case 503:
      return 'Try again shortly, or switch models with /model.';
    default:
      return 'Try again shortly.';
  }
}

export function isGenericHttpErrorText(text: string): boolean {
  const normalized = String(text ?? '')
    .trim()
    .replace(/^https?\s*/i, '')
    .replace(/^\d{3}\s*[-:·]?\s*/, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
  return (
    !normalized ||
    /^(gateway time-?out|gateway timeout|bad gateway|service unavailable|service temporarily unavailable|internal server error|server error|error|not found|forbidden|unauthorized|too many requests|request timeout|request timed out|rate limit(?: exceeded)?|payment required|bad request|unprocessable entity|conflict)$/.test(
      normalized
    )
  );
}
