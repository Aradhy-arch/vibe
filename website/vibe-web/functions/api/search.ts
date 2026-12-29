import {
  corsHeaders,
  jsonResponse,
  PagesFunction,
  searchTracksAcrossProviders,
  searchTracksWithDebug,
} from '../_lib/providers';

export const onRequest: PagesFunction = async ({ request }) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }

  const url = new URL(request.url);
  const query = (url.searchParams.get('q') || '').trim();
  const debugMode =
    url.searchParams.get('debug') === '1' || url.searchParams.get('debug') === 'true';

  if (!query) {
    return jsonResponse({ error: 'Missing q query parameter' }, 400);
  }

  if (debugMode) {
    const debug = await searchTracksWithDebug(query, true);
    return jsonResponse(
      {
        query,
        resultsCount: debug.results.length,
        results: debug.results,
        attempts: debug.attempts,
      },
      200,
      'no-store'
    );
  }

  const results = await searchTracksAcrossProviders(query);
  return jsonResponse(
    {
      query,
      resultsCount: results.length,
      results,
    },
    200,
    'public, max-age=300'
  );
};
