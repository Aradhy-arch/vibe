import {
  corsHeaders,
  jsonResponse,
  PagesFunction,
  searchTracksAcrossProviders,
} from '../_lib/providers';

export const onRequest: PagesFunction = async ({ request }) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }

  const url = new URL(request.url);
  const query = (url.searchParams.get('q') || '').trim();

  if (!query) {
    return jsonResponse({ error: 'Missing q query parameter' }, 400);
  }

  const results = await searchTracksAcrossProviders(query);
  return jsonResponse(results, 200, 'public, max-age=300');
};
