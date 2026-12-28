import {
  corsHeaders,
  jsonResponse,
  PagesFunction,
  resolveStreamAcrossProviders,
} from '../_lib/providers';

export const onRequest: PagesFunction = async ({ request }) => {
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

  const resolved = await resolveStreamAcrossProviders(rawId, query);
  if (!resolved) {
    return jsonResponse({ error: 'No audio stream available from upstream providers' }, 502);
  }

  if (proxyMode) {
    const upstreamHeaders = new Headers();
    const range = request.headers.get('Range');
    if (range) upstreamHeaders.set('Range', range);
    upstreamHeaders.set('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36');

    const upstream = await fetch(resolved.url, {
      method: request.method === 'HEAD' ? 'HEAD' : 'GET',
      headers: upstreamHeaders,
      redirect: 'follow',
    });

    if (!upstream.ok && upstream.status !== 206) {
      return jsonResponse({ error: `Upstream audio returned ${upstream.status}` }, 502);
    }

    const resHeaders = new Headers(
      corsHeaders({
        'Content-Type': upstream.headers.get('Content-Type') || resolved.mimeType || 'audio/mp4',
        'Accept-Ranges': upstream.headers.get('Accept-Ranges') || 'bytes',
        'Cache-Control': 'public, max-age=1800',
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

  return jsonResponse(resolved, 200, 'public, max-age=1800');
};
