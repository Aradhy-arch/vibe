import {
  corsHeaders,
  evictStreamCache,
  jsonResponse,
  MultiStreamResolution,
  PagesFunction,
  resolveStreamCandidates,
  StreamCandidate,
} from '../_lib/providers';

function getEdgeCache(): Cache | null {
  try {
    const storage = caches as unknown as { default?: Cache };
    return storage?.default ?? null;
  } catch {
    return null;
  }
}

function buildCandidateCacheRequest(rawId: string, query: string): Request {
  const keyUrl = `https://vibe-stream-cache.internal/v1?id=${encodeURIComponent(rawId)}&q=${encodeURIComponent(query)}`;
  return new Request(keyUrl, { method: 'GET' });
}

async function readEdgeCachedCandidates(
  rawId: string,
  query: string
): Promise<MultiStreamResolution | null> {
  const cache = getEdgeCache();
  if (!cache) return null;
  try {
    const match = await cache.match(buildCandidateCacheRequest(rawId, query));
    if (!match) return null;
    return (await match.json()) as MultiStreamResolution;
  } catch {
    return null;
  }
}

async function writeEdgeCachedCandidates(
  rawId: string,
  query: string,
  resolved: MultiStreamResolution
): Promise<void> {
  const cache = getEdgeCache();
  if (!cache) return;
  try {
    const res = new Response(JSON.stringify(resolved), {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=900',
      },
    });
    await cache.put(buildCandidateCacheRequest(rawId, query), res);
  } catch {}
}

async function purgeEdgeCachedCandidates(rawId: string, query: string): Promise<void> {
  const cache = getEdgeCache();
  if (!cache) return;
  try {
    await cache.delete(buildCandidateCacheRequest(rawId, query));
  } catch {}
}

function isValidAudioUpstreamResponse(res: Response): boolean {
  if (!res.ok && res.status !== 206) return false;
  const ct = (res.headers.get('Content-Type') || '').toLowerCase();
  if (
    ct.includes('text/html') ||
    ct.includes('application/json') ||
    ct.includes('text/plain') ||
    ct.includes('application/xml')
  ) {
    return false;
  }
  return true;
}

function pickAudioContentType(upstream: Response, candidate: StreamCandidate): string {
  const raw = (upstream.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  if (raw && raw.startsWith('audio/')) return raw;
  return candidate.mimeType || 'audio/mp4';
}

async function tryProxyCandidates(
  request: Request,
  candidates: StreamCandidate[]
): Promise<{ response: Response; candidate: StreamCandidate } | { timedOut: boolean }> {
  let timedOut = false;

  for (const candidate of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 10500);

    try {
      const upstreamHeaders = new Headers();
      const range = request.headers.get('Range');
      if (range) upstreamHeaders.set('Range', range);
      upstreamHeaders.set('Accept', '*/*');
      upstreamHeaders.set('Accept-Encoding', 'identity');
      upstreamHeaders.set(
        'User-Agent',
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      );

      const upstream = await fetch(candidate.url, {
        method: request.method === 'HEAD' ? 'HEAD' : 'GET',
        headers: upstreamHeaders,
        redirect: 'follow',
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (isValidAudioUpstreamResponse(upstream)) {
        return { response: upstream, candidate };
      }

      try {
        await upstream.body?.cancel();
      } catch {}
    } catch {
      clearTimeout(timer);
    }
  }

  return { timedOut };
}

export const onRequest: PagesFunction = async ({ request, waitUntil }) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }

  const url = new URL(request.url);
  const rawId = (url.searchParams.get('id') || url.searchParams.get('v') || '').trim();
  const query = (url.searchParams.get('q') || '').trim();
  const proxyMode =
    url.searchParams.get('proxy') === '1' || url.searchParams.get('proxy') === 'true';

  if (!rawId && !query) {
    return jsonResponse({ error: 'Missing id or q query parameter' }, 400);
  }

  let resolved = await readEdgeCachedCandidates(rawId, query);
  if (!resolved) {
    resolved = await resolveStreamCandidates(rawId, query, false);
    if (resolved) {
      waitUntil(writeEdgeCachedCandidates(rawId, query, resolved));
    }
  }

  if (!resolved || resolved.candidates.length === 0) {
    return jsonResponse({ error: 'No audio stream available from upstream providers' }, 502);
  }

  if (proxyMode) {
    let attempt = await tryProxyCandidates(request, resolved.candidates);

    if (!('response' in attempt)) {
      evictStreamCache(rawId, query);
      await purgeEdgeCachedCandidates(rawId, query);
      const fresh = await resolveStreamCandidates(rawId, query, true);
      if (fresh && fresh.candidates.length > 0) {
        waitUntil(writeEdgeCachedCandidates(rawId, query, fresh));
        attempt = await tryProxyCandidates(request, fresh.candidates);
      }
    }

    if (!('response' in attempt)) {
      return jsonResponse(
        { error: 'Upstream audio stream is unavailable or timed out' },
        attempt.timedOut ? 504 : 502
      );
    }

    const { response: upstream, candidate } = attempt;
    const resHeaders = new Headers(
      corsHeaders({
        'Content-Type': pickAudioContentType(upstream, candidate),
        'Accept-Ranges': upstream.headers.get('Accept-Ranges') || 'bytes',
        'Cache-Control': 'no-store',
      })
    );

    const contentLength = upstream.headers.get('Content-Length');
    const contentRange = upstream.headers.get('Content-Range');
    if (contentLength) resHeaders.set('Content-Length', contentLength);
    if (contentRange) resHeaders.set('Content-Range', contentRange);

    return new Response(request.method === 'HEAD' ? null : upstream.body, {
      status: upstream.status,
      headers: resHeaders,
    });
  }

  return jsonResponse(
    {
      url: resolved.url,
      mimeType: resolved.mimeType,
      duration: resolved.duration,
      videoId: resolved.videoId,
    },
    200,
    'public, max-age=900'
  );
};
