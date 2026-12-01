/**
 * Converts internal native/Java/ExoPlayer/network error strings into concise,
 * user-friendly messages so raw exception codes are never surfaced in the UI.
 */
export function toFriendlyErrorMessage(
  rawError: unknown,
  fallback: string = 'Something went wrong. Please try again.'
): string {
  const raw =
    typeof rawError === 'string'
      ? rawError
      : rawError instanceof Error
        ? rawError.message
        : '';

  if (!raw || !raw.trim()) {
    return fallback;
  }

  const lower = raw.toLowerCase();

  if (
    lower.includes('network') ||
    lower.includes('timeout') ||
    lower.includes('unknownhost') ||
    lower.includes('connect') ||
    lower.includes('unreachable') ||
    lower.includes('socket') ||
    lower.includes('offline')
  ) {
    return 'Network issue — check your connection and try again.';
  }

  if (
    lower.includes('java.') ||
    lower.includes('javax.') ||
    lower.includes('androidx.') ||
    lower.includes('kotlin.') ||
    lower.includes('okhttp') ||
    lower.includes('exoplayer') ||
    lower.includes('playbackexception') ||
    lower.includes('source error') ||
    lower.includes('error_code') ||
    lower.includes('403') ||
    lower.includes('404') ||
    lower.includes('429') ||
    lower.includes('500') ||
    lower.includes('503') ||
    lower.includes('exception') ||
    lower.includes('sqlite') ||
    lower.includes('unexpectednativetype')
  ) {
    return fallback;
  }

  return raw;
}
