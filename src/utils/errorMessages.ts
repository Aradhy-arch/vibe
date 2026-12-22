/**
 * Converts internal native/Java/ExoPlayer/network error strings into concise,
 * user-friendly messages so raw exception codes are never surfaced in the UI.
 */
function extractErrorString(rawError: unknown): string {
  if (typeof rawError === 'string') return rawError;
  if (rawError instanceof Error) return rawError.message;
  if (rawError && typeof rawError === 'object') {
    const obj = rawError as Record<string, unknown>;
    const msg =
      (typeof obj.message === 'string' && obj.message) ||
      (typeof obj.error_description === 'string' && obj.error_description) ||
      (typeof obj.error === 'string' && obj.error) ||
      '';
    const details = typeof obj.details === 'string' ? obj.details : '';
    const code = typeof obj.code === 'string' ? obj.code : '';
    if (msg) {
      if (details && !msg.includes(details) && details.length < 80) {
        return `${msg} (${details})`;
      }
      if (code && !msg.includes(code)) {
        return `${msg} [${code}]`;
      }
      return msg;
    }
  }
  return '';
}

export function toFriendlyErrorMessage(
  rawError: unknown,
  fallback: string = 'Something went wrong. Please try again.'
): string {
  const raw = extractErrorString(rawError);

  if (!raw || !raw.trim()) {
    return fallback;
  }

  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();

  // Detect any offline / DNS / timeout / TLS / connectivity error (including Java/OkHttp wording)
  if (
    lower.includes('network') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('unknownhost') ||
    lower.includes('unable to resolve host') ||
    lower.includes('no address associated') ||
    lower.includes('failed to connect') ||
    lower.includes('econnrefused') ||
    lower.includes('enetunreach') ||
    lower.includes('ehostunreach') ||
    lower.includes('connection reset') ||
    lower.includes('connection closed') ||
    lower.includes('broken pipe') ||
    lower.includes('connect') ||
    lower.includes('unreachable') ||
    lower.includes('socket') ||
    lower.includes('offline') ||
    lower.includes('internet') ||
    lower.includes('ssl') ||
    lower.includes('handshake') ||
    lower.includes('certpath') ||
    lower.includes('trust anchor')
  ) {
    return 'No internet connection — check your connection and try again.';
  }

  // Strip/hide any Java/Kotlin/Android/NewPipe/ExoPlayer/SQLite/stacktrace internals
  if (
    trimmed.includes('\n') ||
    trimmed.length > 130 ||
    /[a-z]+\.[a-z]+\.[A-Za-z]/.test(trimmed) ||
    lower.includes('call to function') ||
    lower.includes('caused by:') ||
    lower.includes('org.schabi') ||
    lower.includes('newpipe') ||
    lower.includes('java.') ||
    lower.includes('javax.') ||
    lower.includes('android.') ||
    lower.includes('androidx.') ||
    lower.includes('kotlin.') ||
    lower.includes('okhttp') ||
    lower.includes('exoplayer') ||
    lower.includes('media3') ||
    lower.includes('playbackexception') ||
    lower.includes('httpdatasource') ||
    lower.includes('datasource') ||
    lower.includes('unrecognizedinputformat') ||
    lower.includes('extractionexception') ||
    lower.includes('parsingexception') ||
    lower.includes('recaptcha') ||
    lower.includes('source error') ||
    lower.includes('error_code') ||
    lower.includes('403') ||
    lower.includes('404') ||
    lower.includes('429') ||
    lower.includes('500') ||
    lower.includes('502') ||
    lower.includes('503') ||
    lower.includes('exception') ||
    lower.includes('sqlite') ||
    lower.includes('unexpectednativetype')
  ) {
    return fallback;
  }

  return trimmed;
}
