import {
  corsHeaders,
  evictStreamCache,
  jsonResponse,
  MultiStreamResolution,
  PagesFunction,
  resolveStreamCandidates,
  resolveStreamCandidatesWithDebug,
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

function isValidAudioUpstreamResponse(res: Response, method: string): { valid: boolean; reason?: string } {
  if (!res.ok && res.status !== 206) {
    return { valid: false, reason: `Upstream returned ${res.status}` };
  }
  if (method !== 'HEAD' && !res.body) {
    return { valid: false, reason: 'Upstream returned an empty body' };
  }
  const contentLength = res.headers.get('Content-Length');
  if (method !== 'HEAD' && contentLength === '0') {
    return { valid: false, reason: 'Upstream returned 0 bytes' };
  }
  const ct = (res.headers.get('Content-Type') || '').toLowerCase();
  if (
    ct.includes('text/html') ||
    ct.includes('application/json') ||
    ct.includes('text/plain') ||
    ct.includes('application/xml')
  ) {
    return { valid: false, reason: `Unexpected content-type ${ct.split(';')[0]}` };
  }
  return { valid: true };
}

function pickAudioContentType(upstream: Response, candidate: StreamCandidate): string {
  const raw = (upstream.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  if (raw && raw.startsWith('audio/')) return raw;
  return candidate.mimeType || 'audio/mp4';
}

interface ProxyFailure {
  timedOut: boolean;
  lastStatus: number;
  message: string;
  shortReason: string;
}

async function tryProxyCandidates(
  request: Request,
  candidates: StreamCandidate[]
): Promise<{ response: Response; candidate: StreamCandidate } | ProxyFailure> {
  let timedOut = false;
  let lastStatus = 502;
  let message = 'Upstream audio stream is unavailable';
  let shortReason = 'Stream 502';

  for (const candidate of candidates) {
    const controller = new AbortController();
    let didTimeout = false;
    const timer = setTimeout(() => {
      didTimeout = true;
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

      const method = request.method === 'HEAD' ? 'HEAD' : 'GET';
      const upstream = await fetch(candidate.url, {
        method,
        headers: upstreamHeaders,
        redirect: 'follow',
        signal: controller.signal,
      });

      clearTimeout(timer);

      const check = isValidAudioUpstreamResponse(upstream, method);
      if (check.valid) {
        return { response: upstream, candidate };
      }

      lastStatus = upstream.status || 502;
      message = check.reason || `Upstream audio returned ${lastStatus}`;
      shortReason =
        upstream.status && upstream.status >= 400
          ? `Stream ${upstream.status}`
          : check.reason || 'Empty stream';

      try {
        await upstream.body?.cancel();
      } catch {}
    } catch (err) {
      clearTimeout(timer);
      if (didTimeout) {
        lastStatus = 504;
        message = 'Upstream audio request timed out';
        shortReason = 'Timeout';
      } else {
        lastStatus = 502;
        message = err instanceof Error ? err.message : 'Upstream fetch failed';
        shortReason = 'Stream 502';
      }
    }
  }

  return { timedOut, lastStatus, message, shortReason };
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
  const debugMode =
    url.searchParams.get('debug') === '1' || url.searchParams.get('debug') === 'true';

  if (!rawId && !query) {
    return jsonResponse({ error: 'Missing id or q query parameter', reason: 'Missing track id' }, 400);
  }

  if (debugMode) {
    const debug = await resolveStreamCandidatesWithDebug(rawId, query, true, true);
    return jsonResponse(
      {
        id: rawId,
        query,
        targetVideoId: debug.targetVideoId,
        cacheHit: debug.cacheHit,
        resolved: debug.resolved
          ? {
              videoId: debug.resolved.videoId,
              duration: debug.resolved.duration,
              mimeType: debug.resolved.mimeType,
              candidatesCount: debug.resolved.candidates.length,
              url: debug.resolved.url,
            }
          : null,
        searchAttempts: debug.searchAttempts,
        streamAttempts: debug.streamAttempts,
      },
      200,
      'no-store'
    );
  }

  let resolved = await readEdgeCachedCandidates(rawId, query);
  if (!resolved) {
    resolved = await resolveStreamCandidates(rawId, query, false);
    if (resolved) {
      waitUntil(writeEdgeCachedCandidates(rawId, query, resolved));
    }
  }

  if (!resolved || resolved.candidates.length === 0) {
    return jsonResponse(
      {
        error: 'No audio stream available from upstream providers',
        upstreamStatus: 502,
        reason: 'Stream 502',
      },
      502
    );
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
      const responseStatus =
        attempt.lastStatus >= 400 && attempt.lastStatus < 600
          ? attempt.lastStatus
          : attempt.timedOut
            ? 504
            : 502;
      return jsonResponse(
        {
          error: attempt.message,
          upstreamStatus: attempt.lastStatus,
          reason: attempt.shortReason,
        },
        responseStatus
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
