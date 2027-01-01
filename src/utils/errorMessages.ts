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

  // Map specific ExoPlayer / NewPipe / YouTube / HTTP errors to friendly messages BEFORE generic filter
  // YouTube bot-check / sign-in walls
  if (
    lower.includes('sign in to confirm') ||
    lower.includes('not a bot') ||
    lower.includes('login_required') ||
    lower.includes('recaptcha')
  ) {
    return 'YouTube temporarily blocked playback — please try again shortly.';
  }

  // Age / geographic / membership restrictions
  if (
    lower.includes('age-restricted') ||
    lower.includes('age restricted') ||
    lower.includes('confirm your age')
  ) {
    return 'This track is age-restricted and cannot be streamed.';
  }
  if (
    lower.includes('geographic restriction') ||
    lower.includes('geo-restricted') ||
    lower.includes('not made this video available in your country') ||
    lower.includes("client's country")
  ) {
    return 'This track is unavailable in your region.';
  }
  if (
    lower.includes('music premium') ||
    lower.includes('paid video') ||
    lower.includes('members-only') ||
    lower.includes('members only')
  ) {
    return 'This track requires YouTube Music Premium or channel membership.';
  }

  // Stream resolution failure surfaced from native NewPipeService
  if (
    lower.includes('stream resolution failed') ||
    lower.includes('no playable audio')
  ) {
    return 'Could not resolve a playable audio stream — please try again.';
  }

  // Unrecognized input format / codec issues
  if (
    lower.includes('unrecognizedinputformat') ||
    lower.includes('unrecognized format') ||
    lower.includes('error_code_parsing_container_unsupported') ||
    lower.includes('codec') ||
    lower.includes('unsupported') ||
    lower.includes('format not supported')
  ) {
    return 'Audio format not supported — try a different track.';
  }

  // NewPipe / YouTube extraction failures
  if (
    lower.includes('extractionexception') ||
    lower.includes('extraction failed') ||
    lower.includes('newpipe') && (lower.includes('extract') || lower.includes('parse') || lower.includes('fail'))
  ) {
    return 'Could not extract audio stream — the track may be unavailable.';
  }

  // Parsing / manifest errors
  if (
    lower.includes('parsingexception') ||
    lower.includes('parsing failed') ||
    lower.includes('manifest') ||
    lower.includes('dash') && lower.includes('error')
  ) {
    return 'Could not load track info — please try again.';
  }

  // HTTP status codes with context
  if (lower.includes('403') || lower.includes('forbidden')) {
    return 'Stream expired or blocked (403) — please try again.';
  }
  if (lower.includes('404') || lower.includes('not found')) {
    return 'Track no longer available.';
  }
  if (lower.includes('429') || lower.includes('too many requests')) {
    return 'Too many requests — please wait a moment and try again.';
  }
  if (lower.includes('500') || lower.includes('502') || lower.includes('503') || lower.includes('504')) {
    return 'Music service temporarily unavailable — please try again shortly.';
  }

  // Generic playback exception
  if (
    lower.includes('playbackexception') ||
    lower.includes('error_code_io_bad_http_status') ||
    (lower.includes('exoplayer') && (lower.includes('error') || lower.includes('fail')))
  ) {
    return 'Playback failed — check your connection and try again.';
  }

  // HTTP data source errors
  if (
    lower.includes('httpdatasource') ||
    lower.includes('error_code_io_') ||
    lower.includes('datasource') && (lower.includes('error') || lower.includes('fail'))
  ) {
    return 'Could not load audio stream — please try again.';
  }

  // SQLite / database errors
  if (lower.includes('sqlite')) {
    return 'Local data error — please restart the app.';
  }

  // Strip/hide any Java/Kotlin/Android/NewPipe/ExoPlayer/SQLite/stacktrace internals
  if (
    trimmed.includes('\n') ||
    trimmed.length > 130 ||
    /[a-z]+\.[a-z]+\.[A-Za-z]/.test(trimmed) ||
    lower.includes('call to function') ||
    lower.includes('caused by:') ||
    lower.includes('org.schabi') ||
    lower.includes('java.') ||
    lower.includes('javax.') ||
    lower.includes('android.') ||
    lower.includes('androidx.') ||
    lower.includes('kotlin.') ||
    lower.includes('okhttp') ||
    lower.includes('media3') ||
    lower.includes('source error') ||
    lower.includes('error_code') ||
    lower.includes('exception') ||
    lower.includes('unexpectednativetype')
  ) {
    return fallback;
  }

  return trimmed;
}
