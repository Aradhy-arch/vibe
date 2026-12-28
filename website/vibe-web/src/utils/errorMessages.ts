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
    return msg;
  }
  return '';
}

export function toFriendlyErrorMessage(
  rawError: unknown,
  fallback: string = 'Something went wrong. Please try again.'
): string {
  const raw = extractErrorString(rawError);
  if (!raw || !raw.trim()) return fallback;

  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();

  if (
    lower.includes('network') ||
    lower.includes('failed to fetch') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('offline') ||
    lower.includes('internet')
  ) {
    return 'No internet connection — check your connection and try again.';
  }

  // Never leak URLs, paths, HTTP status internals, or stack traces in UI text
  if (
    trimmed.includes('\n') ||
    trimmed.length > 130 ||
    /https?:\/\//i.test(trimmed) ||
    trimmed.includes('/api') ||
    lower.includes('supabase') ||
    lower.includes('piped') ||
    lower.includes('invidious') ||
    lower.includes('worker') ||
    lower.includes('cors') ||
    lower.includes('403') ||
    lower.includes('404') ||
    lower.includes('429') ||
    lower.includes('500') ||
    lower.includes('502') ||
    lower.includes('503') ||
    lower.includes('exception')
  ) {
    return fallback;
  }

  return trimmed;
}
